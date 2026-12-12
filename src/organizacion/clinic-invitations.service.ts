import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { Clinic } from './entities/clinic.entity';
import { ClinicRole } from './entities/clinic-role.entity';
import {
  CLINIC_INVITATION_DIGEST_PREFIX,
  ClinicInvitation,
  type ClinicInvitationStatus,
} from './entities/clinic-invitation.entity';
import { ClinicInvitationRole } from './entities/clinic-invitation-role.entity';
import { ClinicMembership } from './entities/clinic-membership.entity';
import { ClinicMembershipRole } from './entities/clinic-membership-role.entity';
import { Usuario } from '../gestion/usuarios/entities/usuario.entity';
import { Persona } from '../gestion/personas/entities/persona.entity';
import {
  UsuariosService,
  normalizeAccountEmail,
} from '../gestion/usuarios/usuarios.service';
import { NotificationsService } from '../common/notifications/notifications.service';
import { SecurityEventsService } from '../identidad/security-events.service';
import { buildVerificationUrl } from '../identidad/email-verification.service';

/**
 * OD-006 INV-1/INV-2 — Invitaciones administrativas a una clínica.
 *
 * - La clínica y los roles los fija el SERVIDOR al emitir; el token no transporta datos.
 * - Token opaco de 32 bytes; en BD solo SHA-256 con prefijo de propósito.
 * - Una sola invitación pendiente por clínica+correo (la anterior se revoca).
 * - Cuenta inexistente: se crea Persona + Usuario `pending_email` con contraseña
 *   inutilizable (nunca duplica). La aceptación verifica el correo y fija la contraseña.
 * - Cuenta existente activa: acepta con sesión del MISMO usuario.
 * - Aceptar crea la membresía `active` con EXACTAMENTE los roles de la invitación.
 *   Membresía existente (cualquier estado): 409, sin reactivación silenciosa.
 * - Toda operación audita en security_events dentro de su transacción.
 * - Rechazo genérico 400 para token desconocido, vencido, aceptado o revocado.
 */
export const INVITABLE_ROLE_CODES = [
  'clinic_admin',
  'dentist',
  'receptionist',
] as const;
export const INVITATION_TTL_MS = 48 * 60 * 60 * 1000;
export const RESEND_COOLDOWN_MS = 60 * 1000;
export const MAX_RESENDS = 5;
export const INVITATION_INVALID_MESSAGE =
  'La invitación es inválida, ya se usó, fue revocada o venció.';

export interface IssueInvitationInput {
  email: string;
  nombre?: string;
  apellido?: string;
  role_codes: string[];
}

export interface PublicInvitation {
  id: number;
  clinic_id: number;
  email: string;
  status: ClinicInvitationStatus | 'expired';
  roles: string[];
  created_at: Date;
  expires_at: Date;
  last_sent_at: Date | null;
  resend_count: number;
  email_sent?: boolean;
}

interface Delivery {
  to: string;
  recipientName: string;
  clinicName: string;
  roleNames: string[];
  inviterName: string;
  token: string;
  expiresAt: Date;
  needsPassword: boolean;
}

export function digestInvitationToken(token: string): Buffer {
  return crypto
    .createHash('sha256')
    .update(CLINIC_INVITATION_DIGEST_PREFIX + token, 'utf8')
    .digest();
}

function isDuplicate(error: unknown): boolean {
  const e = error as { code?: string; driverError?: { code?: string } };
  return e?.code === 'ER_DUP_ENTRY' || e?.driverError?.code === 'ER_DUP_ENTRY';
}

/** Estado visible: una pendiente vencida se informa como `expired`. */
export function visibleStatus(
  inv: Pick<ClinicInvitation, 'status' | 'expires_at'>,
  now: Date,
): ClinicInvitationStatus | 'expired' {
  return inv.status === 'pending' && inv.expires_at.getTime() <= now.getTime()
    ? 'expired'
    : inv.status;
}

/** a***@d***.com — para la vista previa pública sin revelar el correo completo. */
export function maskEmail(email: string): string {
  const [local, domain = ''] = email.split('@');
  const [host, ...tld] = domain.split('.');
  return `${local.slice(0, 1)}***@${host.slice(0, 1)}***${tld.length ? '.' + tld.join('.') : ''}`;
}

@Injectable()
export class ClinicInvitationsService {
  private readonly logger = new Logger(ClinicInvitationsService.name);

  constructor(
    @InjectRepository(ClinicInvitation)
    private readonly invitations: Repository<ClinicInvitation>,
    private readonly usuariosService: UsuariosService,
    private readonly notifications: NotificationsService,
    private readonly events: SecurityEventsService,
    private readonly config: ConfigService,
  ) {}

  protected now(): Date {
    return new Date();
  }

  protected generateToken(): string {
    return crypto.randomBytes(32).toString('base64url');
  }

  private get manager(): EntityManager {
    return this.invitations.manager;
  }

  private async roleCodesByInvitation(
    m: EntityManager,
    clinicId: number,
    ids: number[],
  ): Promise<Map<number, string[]>> {
    const out = new Map<number, string[]>();
    if (!ids.length) return out;
    const rows = await m.getRepository(ClinicInvitationRole).find({
      where: { clinic_id: clinicId, invitation_id: In(ids) },
    });
    const roleIds = [...new Set(rows.map((r) => r.clinic_role_id))];
    const roles = roleIds.length
      ? await m.getRepository(ClinicRole).find({ where: { id: In(roleIds) } })
      : [];
    const codeById = new Map(roles.map((r) => [r.id, r.code]));
    for (const r of rows) {
      const list = out.get(r.invitation_id) ?? [];
      list.push(codeById.get(r.clinic_role_id) ?? '?');
      out.set(r.invitation_id, list.sort());
    }
    return out;
  }

  private toPublic(
    inv: ClinicInvitation,
    roles: string[],
    now: Date,
  ): PublicInvitation {
    return {
      id: inv.id,
      clinic_id: inv.clinic_id,
      email: inv.email_normalized,
      status: visibleStatus(inv, now),
      roles,
      created_at: inv.created_at,
      expires_at: inv.expires_at,
      last_sent_at: inv.last_sent_at,
      resend_count: inv.resend_count,
    };
  }

  private async lockActiveClinic(
    m: EntityManager,
    clinicId: number,
  ): Promise<Clinic> {
    const clinic = await m.getRepository(Clinic).findOne({
      where: { id: clinicId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!clinic) throw new NotFoundException('Clínica no encontrada.');
    if (clinic.status !== 'active')
      throw new ConflictException('La clínica no está activa.');
    return clinic;
  }

  private async displayName(m: EntityManager, userId: number): Promise<string> {
    const user = await m.getRepository(Usuario).findOne({
      where: { id: userId },
      loadEagerRelations: false,
    });
    if (!user) return 'Administración de la plataforma';
    const persona = await m.getRepository(Persona).findOne({
      where: { id: user.persona_id },
      loadEagerRelations: false,
    });
    return persona
      ? `${persona.nombre} ${persona.apellido}`.trim()
      : user.email;
  }

  private async deliver(d: Delivery | null): Promise<boolean> {
    if (!d) return false;
    const url = buildVerificationUrl(
      this.config.get('FRONTEND_URL'),
      d.token,
      'invitacion',
    );
    if (!url) {
      this.logger.error(
        'FRONTEND_URL ausente o inválida: invitación sin enviar.',
      );
      return false;
    }
    try {
      await this.notifications.sendClinicInvitation(d.to, {
        recipientName: d.recipientName,
        clinicName: d.clinicName,
        roleNames: d.roleNames,
        invitedByName: d.inviterName,
        acceptUrl: url,
        expiresAt: d.expiresAt,
        needsPassword: d.needsPassword,
      });
      return true;
    } catch {
      // Nunca se registra el error crudo (podría contener el cuerpo con el enlace).
      this.logger.error('No se pudo enviar la invitación; puede reenviarse.');
      return false;
    }
  }

  // ------------------------------------------------------------------ emisión

  async issue(
    clinicId: number,
    input: IssueInvitationInput,
    actorUserId: number,
  ): Promise<PublicInvitation> {
    const email = normalizeAccountEmail(input.email);
    const codes = [...new Set(input.role_codes)].sort();
    if (
      !codes.length ||
      codes.some(
        (c) => !(INVITABLE_ROLE_CODES as readonly string[]).includes(c),
      )
    )
      throw new UnprocessableEntityException(
        'Algún rol no puede asignarse por invitación.',
      );
    const token = this.generateToken();
    const at = this.now();
    const expiresAt = new Date(at.getTime() + INVITATION_TTL_MS);
    const unusableHash = await bcrypt.hash(
      crypto.randomBytes(32).toString('base64url'),
      10,
    );

    let result: { invitation: ClinicInvitation; delivery: Delivery };
    try {
      result = await this.manager.transaction(async (m) => {
        const clinic = await this.lockActiveClinic(m, clinicId);
        const roles = await m
          .getRepository(ClinicRole)
          .find({ where: { code: In(codes) } });
        if (roles.length !== codes.length)
          throw new UnprocessableEntityException(
            'Algún rol no existe en el catálogo.',
          );

        const users = m.getRepository(Usuario);
        let user = await users.findOne({
          where: { email_normalized: email },
          loadEagerRelations: false,
          lock: { mode: 'pessimistic_write' },
        });
        let recipientName: string;
        if (user) {
          if (
            user.account_status === 'suspended' ||
            user.account_status === 'disabled'
          )
            throw new UnprocessableEntityException(
              'No se puede invitar a esta cuenta.',
            );
          const member = await m.getRepository(ClinicMembership).findOne({
            where: { clinic_id: clinic.id, user_id: user.id },
          });
          if (member)
            throw new ConflictException(
              'La cuenta ya es miembro de esta clínica.',
            );
          recipientName = await this.displayName(m, user.id);
        } else {
          const nombre = input.nombre?.trim();
          const apellido = input.apellido?.trim();
          if (!nombre || !apellido)
            throw new UnprocessableEntityException(
              'Indicá nombre y apellido para una cuenta nueva.',
            );
          const persona = await m
            .getRepository(Persona)
            .save(m.getRepository(Persona).create({ nombre, apellido }));
          const res = await users.insert({
            email,
            email_normalized: email,
            password: unusableHash,
            persona_id: persona.id,
            rol_id: null,
            account_status: 'pending_email',
            activo: false,
            email_verified_at: null,
            email_version: 1,
            authz_version: 1,
            es_temporal: false,
          });
          const id = Number(res.identifiers[0]?.id);
          user = await users.findOneOrFail({
            where: { id },
            loadEagerRelations: false,
          });
          recipientName = nombre;
        }

        // Una sola pendiente por clínica+correo: la anterior queda revocada.
        await m.getRepository(ClinicInvitation).update(
          {
            clinic_id: clinic.id,
            email_normalized: email,
            status: 'pending',
          },
          {
            status: 'revoked',
            active_slot: null,
            revoked_at: at,
            revoked_by: actorUserId,
          },
        );
        const invitation = await m.getRepository(ClinicInvitation).save(
          m.getRepository(ClinicInvitation).create({
            clinic_id: clinic.id,
            email_normalized: email,
            invited_user_id: user.id,
            invited_by: actorUserId,
            token_hash: digestInvitationToken(token),
            status: 'pending',
            active_slot: 1,
            created_at: at,
            expires_at: expiresAt,
            last_sent_at: at,
            resend_count: 0,
            accepted_at: null,
            accepted_by: null,
            revoked_at: null,
            revoked_by: null,
          }),
        );
        await m.getRepository(ClinicInvitationRole).insert(
          roles.map((r) => ({
            clinic_id: clinic.id,
            invitation_id: invitation.id,
            clinic_role_id: r.id,
          })),
        );
        await this.events.record(m, {
          event_type: 'invitation.issued',
          result: 'success',
          actor_user_id: actorUserId,
          subject_user_id: user.id,
          clinic_id: clinic.id,
          invitation_id: invitation.id,
          details: {
            roles: codes,
            new_account: user.account_status === 'pending_email',
          },
        });
        return {
          invitation,
          delivery: {
            to: email,
            recipientName,
            clinicName: clinic.name,
            roleNames: roles.map((r) => r.name),
            inviterName: await this.displayName(m, actorUserId),
            token,
            expiresAt,
            needsPassword: user.account_status === 'pending_email',
          },
        };
      });
    } catch (error) {
      if (isDuplicate(error))
        throw new ConflictException(
          'Ya existe una invitación o membresía para ese correo en esta clínica.',
        );
      throw error;
    }
    const sent = await this.deliver(result.delivery);
    return { ...this.toPublic(result.invitation, codes, at), email_sent: sent };
  }

  async list(clinicId: number, status?: string): Promise<PublicInvitation[]> {
    const clinic = await this.manager
      .getRepository(Clinic)
      .findOne({ where: { id: clinicId } });
    if (!clinic) throw new NotFoundException('Clínica no encontrada.');
    const now = this.now();
    const rows = await this.invitations.find({
      where: { clinic_id: clinicId },
      order: { created_at: 'DESC', id: 'DESC' },
    });
    const roles = await this.roleCodesByInvitation(
      this.manager,
      clinicId,
      rows.map((r) => r.id),
    );
    const all = rows.map((r) => this.toPublic(r, roles.get(r.id) ?? [], now));
    return status ? all.filter((i) => i.status === status) : all;
  }

  async resend(
    clinicId: number,
    invitationId: number,
    actorUserId: number,
  ): Promise<PublicInvitation> {
    const token = this.generateToken();
    const at = this.now();
    const { invitation, delivery, roles } = await this.manager.transaction(
      async (m) => {
        const clinic = await this.lockActiveClinic(m, clinicId);
        const repo = m.getRepository(ClinicInvitation);
        const inv = await repo.findOne({
          where: { id: invitationId, clinic_id: clinicId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!inv) throw new NotFoundException('Invitación no encontrada.');
        if (inv.status !== 'pending')
          throw new ConflictException(
            'Solo se pueden reenviar invitaciones pendientes.',
          );
        if (inv.resend_count >= MAX_RESENDS)
          throw new ConflictException(
            'Se alcanzó el máximo de reenvíos para esta invitación.',
          );
        if (
          inv.last_sent_at &&
          at.getTime() - inv.last_sent_at.getTime() < RESEND_COOLDOWN_MS
        )
          throw new ConflictException('Esperá un minuto antes de reenviar.');
        const expiresAt = new Date(at.getTime() + INVITATION_TTL_MS);
        await repo.update(
          { id: inv.id, status: 'pending' },
          {
            token_hash: digestInvitationToken(token),
            expires_at: expiresAt,
            last_sent_at: at,
            resend_count: inv.resend_count + 1,
          },
        );
        const fresh = await repo.findOneOrFail({ where: { id: inv.id } });
        const codes =
          (await this.roleCodesByInvitation(m, clinicId, [inv.id])).get(
            inv.id,
          ) ?? [];
        const roleRows = await m
          .getRepository(ClinicRole)
          .find({ where: { code: In(codes) } });
        const user = inv.invited_user_id
          ? await m.getRepository(Usuario).findOne({
              where: { id: inv.invited_user_id },
              loadEagerRelations: false,
            })
          : null;
        await this.events.record(m, {
          event_type: 'invitation.resent',
          result: 'success',
          actor_user_id: actorUserId,
          subject_user_id: inv.invited_user_id,
          clinic_id: clinicId,
          invitation_id: inv.id,
          details: { resend_count: inv.resend_count + 1 },
        });
        return {
          invitation: fresh,
          roles: codes,
          delivery: {
            to: inv.email_normalized,
            recipientName: user
              ? await this.displayName(m, user.id)
              : inv.email_normalized,
            clinicName: clinic.name,
            roleNames: roleRows.map((r) => r.name),
            inviterName: await this.displayName(m, actorUserId),
            token,
            expiresAt,
            needsPassword: !user || user.account_status === 'pending_email',
          } satisfies Delivery,
        };
      },
    );
    const sent = await this.deliver(delivery);
    return { ...this.toPublic(invitation, roles, at), email_sent: sent };
  }

  async revoke(
    clinicId: number,
    invitationId: number,
    actorUserId: number,
  ): Promise<PublicInvitation> {
    const at = this.now();
    return this.manager.transaction(async (m) => {
      const repo = m.getRepository(ClinicInvitation);
      const inv = await repo.findOne({
        where: { id: invitationId, clinic_id: clinicId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!inv) throw new NotFoundException('Invitación no encontrada.');
      if (inv.status === 'accepted')
        throw new ConflictException('La invitación ya fue aceptada.');
      const roles =
        (await this.roleCodesByInvitation(m, clinicId, [inv.id])).get(inv.id) ??
        [];
      if (inv.status === 'revoked') return this.toPublic(inv, roles, at); // idempotente
      await repo.update(
        { id: inv.id, status: 'pending' },
        {
          status: 'revoked',
          active_slot: null,
          revoked_at: at,
          revoked_by: actorUserId,
        },
      );
      await this.events.record(m, {
        event_type: 'invitation.revoked',
        result: 'success',
        actor_user_id: actorUserId,
        subject_user_id: inv.invited_user_id,
        clinic_id: clinicId,
        invitation_id: inv.id,
      });
      return this.toPublic(
        await repo.findOneOrFail({ where: { id: inv.id } }),
        roles,
        at,
      );
    });
  }

  // ------------------------------------------------------------------ aceptación

  private async findPendingByToken(token: string): Promise<ClinicInvitation> {
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{16,128}$/.test(token))
      throw new BadRequestException(INVITATION_INVALID_MESSAGE);
    const inv = await this.invitations.findOne({
      where: { token_hash: digestInvitationToken(token) },
    });
    if (
      !inv ||
      inv.status !== 'pending' ||
      inv.expires_at.getTime() <= this.now().getTime()
    )
      throw new BadRequestException(INVITATION_INVALID_MESSAGE);
    return inv;
  }

  async preview(token: string) {
    const inv = await this.findPendingByToken(token);
    const clinic = await this.manager
      .getRepository(Clinic)
      .findOne({ where: { id: inv.clinic_id } });
    const user = inv.invited_user_id
      ? await this.manager.getRepository(Usuario).findOne({
          where: { id: inv.invited_user_id },
          loadEagerRelations: false,
        })
      : null;
    const codes =
      (
        await this.roleCodesByInvitation(this.manager, inv.clinic_id, [inv.id])
      ).get(inv.id) ?? [];
    const roles = await this.manager
      .getRepository(ClinicRole)
      .find({ where: { code: In(codes) } });
    return {
      clinic_name: clinic?.name ?? '',
      roles: roles.map((r) => ({ code: r.code, name: r.name })),
      email_hint: maskEmail(inv.email_normalized),
      expires_at: inv.expires_at,
      needs_password: !user || user.account_status === 'pending_email',
    };
  }

  /**
   * @param sessionUserId usuario de la sesión (JWT válido) o null.
   */
  async accept(
    token: string,
    password: string | undefined,
    sessionUserId: number | null,
  ) {
    const discovered = await this.findPendingByToken(token);
    if (!discovered.invited_user_id)
      throw new BadRequestException(INVITATION_INVALID_MESSAGE);
    const hash =
      typeof password === 'string' && password.length >= 8
        ? await bcrypt.hash(password, 10)
        : null;
    const at = this.now();
    try {
      return await this.usuariosService.withLockedUser(
        discovered.invited_user_id,
        async (user, m) => {
          const repo = m.getRepository(ClinicInvitation);
          const inv = await repo.findOne({
            where: { id: discovered.id },
            lock: { mode: 'pessimistic_write' },
          });
          if (
            !inv ||
            inv.status !== 'pending' ||
            inv.expires_at.getTime() <= at.getTime() ||
            !crypto.timingSafeEqual(
              Buffer.from(inv.token_hash),
              digestInvitationToken(token),
            ) ||
            inv.email_normalized !== user.email_normalized
          )
            throw new BadRequestException(INVITATION_INVALID_MESSAGE);
          const clinic = await this.lockActiveClinic(m, inv.clinic_id);

          let activated = false;
          if (user.account_status === 'pending_email') {
            if (!hash)
              throw new UnprocessableEntityException(
                'Elegí una contraseña de al menos 8 caracteres para activar tu cuenta.',
              );
            await m.getRepository(Usuario).update(
              { id: user.id, account_status: 'pending_email' },
              {
                account_status: 'active',
                activo: true,
                email_verified_at: at,
              },
            );
            // Fija la contraseña, incrementa authz_version y revoca refresh/reset previos.
            await this.usuariosService.updatePassword(user.id, hash, m);
            activated = true;
          } else if (user.account_status === 'active') {
            if (sessionUserId === null)
              throw new UnauthorizedException(
                'Iniciá sesión con la cuenta invitada para aceptar.',
              );
            if (sessionUserId !== user.id)
              throw new ForbiddenException(
                'La invitación corresponde a otra cuenta.',
              );
          } else {
            throw new BadRequestException(INVITATION_INVALID_MESSAGE);
          }

          const existing = await m.getRepository(ClinicMembership).findOne({
            where: { clinic_id: clinic.id, user_id: user.id },
          });
          if (existing)
            throw new ConflictException('Ya sos miembro de esta clínica.');
          const membership = await m.getRepository(ClinicMembership).save(
            m.getRepository(ClinicMembership).create({
              clinic_id: clinic.id,
              user_id: user.id,
              status: 'active',
              authz_version: 1,
              suspended_at: null,
              revoked_at: null,
            }),
          );
          const roleRows = await m.getRepository(ClinicInvitationRole).find({
            where: { clinic_id: clinic.id, invitation_id: inv.id },
          });
          await m.getRepository(ClinicMembershipRole).insert(
            roleRows.map((r) => ({
              clinic_id: clinic.id,
              membership_id: membership.id,
              clinic_role_id: r.clinic_role_id,
              status: 'active' as const,
              revoked_at: null,
            })),
          );
          const accepted = await repo.update(
            { id: inv.id, status: 'pending' },
            {
              status: 'accepted',
              active_slot: null,
              accepted_at: at,
              accepted_by: user.id,
            },
          );
          if (accepted.affected !== 1)
            throw new BadRequestException(INVITATION_INVALID_MESSAGE);
          if (!activated) {
            // Privilegios nuevos: el JWT anterior queda inválido en la petición siguiente.
            await m
              .getRepository(Usuario)
              .update(
                { id: user.id },
                { authz_version: () => 'authz_version + 1' },
              );
          }
          const codes =
            (await this.roleCodesByInvitation(m, clinic.id, [inv.id])).get(
              inv.id,
            ) ?? [];
          await this.events.record(m, {
            event_type: 'invitation.accepted',
            result: 'success',
            actor_user_id: user.id,
            subject_user_id: user.id,
            clinic_id: clinic.id,
            invitation_id: inv.id,
            details: { roles: codes, account_activated: activated },
          });
          return {
            clinic_id: clinic.id,
            clinic_name: clinic.name,
            membership_id: membership.id,
            roles: codes,
            account_activated: activated,
          };
        },
      );
    } catch (error) {
      if (isDuplicate(error))
        throw new ConflictException('Ya sos miembro de esta clínica.');
      if (
        (error as { status?: number })?.status === 404 &&
        !(
          error instanceof NotFoundException &&
          String(error.message).includes('Clínica')
        )
      )
        throw new BadRequestException(INVITATION_INVALID_MESSAGE);
      throw error;
    }
  }
}
