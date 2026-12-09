import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Clinic } from './entities/clinic.entity';
import { ClinicRole } from './entities/clinic-role.entity';
import {
  ClinicMembership,
  type ClinicMembershipStatus,
} from './entities/clinic-membership.entity';
import { ClinicMembershipRole } from './entities/clinic-membership-role.entity';
import { Usuario } from '../gestion/usuarios/entities/usuario.entity';
import { Persona } from '../gestion/personas/entities/persona.entity';
import { SecurityEventsService } from '../identidad/security-events.service';
import { INVITABLE_ROLE_CODES } from './clinic-invitations.service';

export const MEMBER_ROLE_ERRORS = {
  notFound: {
    code: 'MEMBER_NOT_FOUND',
    message: 'Miembro no encontrado en esta clínica.',
  },
  notActive: {
    code: 'MEMBERSHIP_NOT_ACTIVE',
    message: 'La membresía no está activa: no se pueden cambiar sus roles.',
  },
  role: { code: 'CLINIC_ROLE_INVALID', message: 'Rol no asignable.' },
  notAssigned: {
    code: 'ROLE_NOT_ASSIGNED',
    message: 'El miembro no tiene ese rol activo.',
  },
  lastRole: {
    code: 'MEMBERSHIP_LAST_ROLE',
    message:
      'Es el único rol activo del miembro. Para quitarlo, revocá el acceso completo.',
  },
} as const;

export interface PublicMember {
  membership_id: number;
  user: { id: number; email: string; nombre: string; apellido: string };
  status: ClinicMembershipStatus;
  roles: Array<{ code: string; name: string; status: 'active' | 'revoked' }>;
  created_at: Date;
}

/**
 * OD-006 — Miembros de una clínica (vista administrativa: cuentas y roles, sin datos
 * clínicos). Revocar:
 * - membresía `revoked` + roles `revoked` (no se borra nada: historial intacto);
 * - incrementa authz_version de la membresía y del usuario: el JWT vigente deja de
 *   servir en la petición siguiente;
 * - idempotente; auditado en security_events dentro de la misma transacción.
 */
@Injectable()
export class ClinicMembersService {
  constructor(
    @InjectRepository(ClinicMembership)
    private readonly memberships: Repository<ClinicMembership>,
    private readonly events: SecurityEventsService,
  ) {}

  protected now(): Date {
    return new Date();
  }

  async list(clinicId: number): Promise<PublicMember[]> {
    const m = this.memberships.manager;
    const clinic = await m
      .getRepository(Clinic)
      .findOne({ where: { id: clinicId } });
    if (!clinic) throw new NotFoundException('Clínica no encontrada.');
    const rows = await this.memberships.find({
      where: { clinic_id: clinicId },
      order: { id: 'ASC' },
    });
    if (!rows.length) return [];
    const users = await m.getRepository(Usuario).find({
      where: { id: In(rows.map((r) => r.user_id)) },
      loadEagerRelations: false,
    });
    const personas = await m.getRepository(Persona).find({
      where: { id: In(users.map((u) => u.persona_id)) },
      loadEagerRelations: false,
    });
    const roleRows = await m.getRepository(ClinicMembershipRole).find({
      where: { clinic_id: clinicId, membership_id: In(rows.map((r) => r.id)) },
    });
    const catalog = await m.getRepository(ClinicRole).find({
      where: {
        id: In([...new Set(roleRows.map((r) => r.clinic_role_id))].concat([0])),
      },
    });
    return rows.map((r) => {
      const u = users.find((x) => x.id === r.user_id);
      const p = personas.find((x) => x.id === u?.persona_id);
      return {
        membership_id: r.id,
        user: {
          id: r.user_id,
          email: u?.email ?? '',
          nombre: p?.nombre ?? '',
          apellido: p?.apellido ?? '',
        },
        status: r.status,
        roles: roleRows
          .filter((x) => x.membership_id === r.id)
          .map((x) => {
            const role = catalog.find((c) => c.id === x.clinic_role_id);
            return {
              code: role?.code ?? '?',
              name: role?.name ?? '?',
              status: x.status,
            };
          }),
        created_at: r.created_at,
      };
    });
  }

  async revoke(
    clinicId: number,
    membershipId: number,
    actorUserId: number,
  ): Promise<{ membership_id: number; status: ClinicMembershipStatus }> {
    const at = this.now();
    return this.memberships.manager.transaction(async (m) => {
      const repo = m.getRepository(ClinicMembership);
      // Búsqueda SIEMPRE por (clinic_id, id): un id de otra clínica es "no encontrado".
      const membership = await repo.findOne({
        where: { id: membershipId, clinic_id: clinicId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!membership)
        throw new NotFoundException('Miembro no encontrado en esta clínica.');
      if (membership.status === 'revoked')
        return { membership_id: membership.id, status: membership.status };
      await repo.update(
        { id: membership.id, clinic_id: clinicId },
        {
          status: 'revoked',
          revoked_at: at,
          authz_version: () => 'authz_version + 1',
        },
      );
      await m.getRepository(ClinicMembershipRole).update(
        {
          clinic_id: clinicId,
          membership_id: membership.id,
          status: 'active',
        },
        { status: 'revoked', revoked_at: at },
      );
      await m
        .getRepository(Usuario)
        .update(
          { id: membership.user_id },
          { authz_version: () => 'authz_version + 1' },
        );
      await this.events.record(m, {
        event_type: 'membership.revoked',
        result: 'success',
        actor_user_id: actorUserId,
        subject_user_id: membership.user_id,
        clinic_id: clinicId,
      });
      return { membership_id: membership.id, status: 'revoked' as const };
    });
  }

  /**
   * Agrega un rol a una membresía ACTIVA de la clínica (multirrol). Reutiliza la fila
   * (clinic_id, membership_id, clinic_role_id) si existía revocada. Idempotente.
   * Incrementa authz_version de la membresía; los permisos se recalculan en la
   * petición siguiente (ClinicContextGuard lee la base en cada petición).
   */
  async grantRole(
    clinicId: number,
    membershipId: number,
    roleCode: string,
    actorUserId: number,
  ) {
    if (!(INVITABLE_ROLE_CODES as readonly string[]).includes(roleCode))
      throw new BadRequestException(MEMBER_ROLE_ERRORS.role);
    await this.memberships.manager.transaction(async (m) => {
      const membership = await this.lockMembership(m, clinicId, membershipId);
      if (membership.status !== 'active')
        throw new ConflictException(MEMBER_ROLE_ERRORS.notActive);
      const role = await m
        .getRepository(ClinicRole)
        .findOne({ where: { code: roleCode } });
      if (!role) throw new BadRequestException(MEMBER_ROLE_ERRORS.role);
      const repo = m.getRepository(ClinicMembershipRole);
      const key = {
        clinic_id: clinicId,
        membership_id: membershipId,
        clinic_role_id: role.id,
      };
      const current = await repo.findOne({ where: key });
      if (current?.status === 'active') return; // ya lo tenía
      if (current)
        await repo.update(key, { status: 'active', revoked_at: null });
      else await repo.insert({ ...key, status: 'active', revoked_at: null });
      await m
        .getRepository(ClinicMembership)
        .update(
          { id: membershipId, clinic_id: clinicId },
          { authz_version: () => 'authz_version + 1' },
        );
      await this.events.record(m, {
        event_type: 'membership.role_granted',
        result: 'success',
        actor_user_id: actorUserId,
        subject_user_id: membership.user_id,
        clinic_id: clinicId,
        details: { role: roleCode },
      });
    });
    return this.member(clinicId, membershipId);
  }

  /**
   * Quita UN rol y conserva los demás. No deja una membresía activa sin roles: para
   * eso está revoke() (acceso completo). Efectivo en la petición siguiente.
   */
  async revokeRole(
    clinicId: number,
    membershipId: number,
    roleCode: string,
    actorUserId: number,
  ) {
    await this.memberships.manager.transaction(async (m) => {
      const membership = await this.lockMembership(m, clinicId, membershipId);
      if (membership.status !== 'active')
        throw new ConflictException(MEMBER_ROLE_ERRORS.notActive);
      const role = await m
        .getRepository(ClinicRole)
        .findOne({ where: { code: roleCode } });
      if (!role) throw new BadRequestException(MEMBER_ROLE_ERRORS.role);
      const repo = m.getRepository(ClinicMembershipRole);
      const active = await repo.find({
        where: {
          clinic_id: clinicId,
          membership_id: membershipId,
          status: 'active',
        },
      });
      if (!active.some((r) => r.clinic_role_id === role.id))
        throw new ConflictException(MEMBER_ROLE_ERRORS.notAssigned);
      if (active.length === 1)
        throw new ConflictException(MEMBER_ROLE_ERRORS.lastRole);
      await repo.update(
        {
          clinic_id: clinicId,
          membership_id: membershipId,
          clinic_role_id: role.id,
        },
        { status: 'revoked', revoked_at: this.now() },
      );
      await m
        .getRepository(ClinicMembership)
        .update(
          { id: membershipId, clinic_id: clinicId },
          { authz_version: () => 'authz_version + 1' },
        );
      await this.events.record(m, {
        event_type: 'membership.role_revoked',
        result: 'success',
        actor_user_id: actorUserId,
        subject_user_id: membership.user_id,
        clinic_id: clinicId,
        details: { role: roleCode },
      });
    });
    return this.member(clinicId, membershipId);
  }

  /** Búsqueda SIEMPRE por (clinic_id, id): un id de otra clínica es "no encontrado". */
  private async lockMembership(
    m: import('typeorm').EntityManager,
    clinicId: number,
    membershipId: number,
  ) {
    const membership = await m.getRepository(ClinicMembership).findOne({
      where: { id: membershipId, clinic_id: clinicId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!membership) throw new NotFoundException(MEMBER_ROLE_ERRORS.notFound);
    return membership;
  }

  private async member(
    clinicId: number,
    membershipId: number,
  ): Promise<PublicMember> {
    const all = await this.list(clinicId);
    const found = all.find((x) => x.membership_id === membershipId);
    if (!found) throw new NotFoundException(MEMBER_ROLE_ERRORS.notFound);
    return found;
  }
}
