import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import {
  EntityManager,
  IsNull,
  MoreThanOrEqual,
  Not,
  Repository,
} from 'typeorm';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import {
  EMAIL_VERIFICATION_PURPOSE,
  EmailVerificationToken,
} from './entities/email-verification-token.entity';
import { Usuario } from '../gestion/usuarios/entities/usuario.entity';
import { Persona } from '../gestion/personas/entities/persona.entity';
import {
  UsuariosService,
  normalizeAccountEmail,
} from '../gestion/usuarios/usuarios.service';
import { NotificationsService } from '../common/notifications/notifications.service';

/**
 * OD-006-B (V1-5) — Registro público + verificación de correo.
 *
 * Contrato (`DISENO_OD_006_IDENTIDAD.md`):
 * - register: crea Persona + Usuario `pending_email` + token, en una transacción;
 *   respuesta uniforme (el controlador responde 202 siempre). Un correo ya
 *   registrado NO modifica la cuenta existente ni emite token.
 * - resend: 202 uniforme; cooldown 60 s y máximo 5/h por cuenta (contado en BD).
 * - confirm: bloquea usuario y luego token (orden estable), consume, activa y revoca
 *   hermanos en un único commit. Rechazo genérico 400 para cualquier token no válido.
 * - El token solo existe en claro en memoria y en el correo; en BD, SHA-256 con
 *   prefijo de propósito. Nunca se registra en logs ni respuestas.
 * - Nunca crea sesión, membresía, rol global ni rol de plataforma.
 */

export const EMAIL_VERIFICATION_DIGEST_PREFIX = 'odonto:email-verify:' as const;
export const VERIFICATION_INVALID_MESSAGE =
  'El enlace de verificación es inválido o expiró.';

export const DEFAULT_VERIFICATION_TTL_MINUTES = 30;
export const MIN_VERIFICATION_TTL_MINUTES = 5;
export const MAX_VERIFICATION_TTL_MINUTES = 24 * 60;
export const RESEND_COOLDOWN_MS = 60 * 1000;
export const RESEND_MAX_PER_HOUR = 5;
const HOUR_MS = 60 * 60 * 1000;
const TOKEN_BYTES = 32;
/** Hash bcrypt descartable para igualar el costo cuando el correo ya existe. */
const BCRYPT_ROUNDS = 10;

export interface RegisterInput {
  email: string;
  password: string;
  nombre: string;
  apellido: string;
}

interface PendingDelivery {
  tokenId: number;
  expiresAt: Date;
  email: string;
  nombre: string;
  token: string;
}

export function digestVerificationToken(token: string): Buffer {
  return crypto
    .createHash('sha256')
    .update(EMAIL_VERIFICATION_DIGEST_PREFIX + token, 'utf8')
    .digest();
}

/** Lee el TTL configurable y lo acota a [5, 1440] minutos. */
export function resolveVerificationTtlMs(raw: unknown): number {
  const parsed =
    typeof raw === 'number'
      ? raw
      : typeof raw === 'string' && /^\d+$/.test(raw.trim())
        ? Number(raw.trim())
        : DEFAULT_VERIFICATION_TTL_MINUTES;
  const minutes = Math.min(
    MAX_VERIFICATION_TTL_MINUTES,
    Math.max(MIN_VERIFICATION_TTL_MINUTES, parsed),
  );
  return minutes * 60 * 1000;
}

/**
 * URL de confirmación desde el origen configurado (nunca desde el Host de la
 * petición). El token viaja en el fragmento, que el navegador no envía al servidor.
 */
export function buildVerificationUrl(
  frontendUrl: unknown,
  token: string,
  page: 'verificar-correo' | 'activar-cuenta' | 'invitacion' = 'verificar-correo',
): string | null {
  if (typeof frontendUrl !== 'string' || !frontendUrl.trim()) return null;
  let base: URL;
  try {
    base = new URL(frontendUrl.trim());
  } catch {
    return null;
  }
  if (base.protocol !== 'https:' && base.protocol !== 'http:') return null;
  if (base.username || base.password || base.search || base.hash) return null;
  const path = base.pathname.replace(/\/+$/, '');
  return `${base.origin}${path}/${page}#token=${token}`;
}

function isDuplicateEntry(error: unknown): boolean {
  return (
    (error as { code?: string })?.code === 'ER_DUP_ENTRY' ||
    (error as { driverError?: { code?: string } })?.driverError?.code ===
      'ER_DUP_ENTRY'
  );
}

@Injectable()
export class EmailVerificationService {
  private readonly logger = new Logger(EmailVerificationService.name);

  constructor(
    @InjectRepository(Usuario)
    private readonly usuarioRepository: Repository<Usuario>,
    @InjectRepository(EmailVerificationToken)
    private readonly tokenRepository: Repository<EmailVerificationToken>,
    private readonly usuariosService: UsuariosService,
    private readonly notificationsService: NotificationsService,
    private readonly configService: ConfigService,
  ) {}

  /** Reloj UTC del servicio: un único instante por operación (sustituible en tests). */
  protected now(): Date {
    return new Date();
  }

  protected generateToken(): string {
    return crypto.randomBytes(TOKEN_BYTES).toString('base64url');
  }

  private ttlMs(): number {
    return resolveVerificationTtlMs(
      this.configService.get('EMAIL_VERIFICATION_TTL_MINUTES'),
    );
  }

  /** Inserta un token nuevo para el usuario (el slot activo debe estar libre). */
  private async issueToken(
    manager: EntityManager,
    user: Pick<Usuario, 'id' | 'email_normalized' | 'email_version'>,
    at: Date,
  ): Promise<{ id: number; token: string; expiresAt: Date }> {
    const token = this.generateToken();
    const saved = await manager.getRepository(EmailVerificationToken).save(
      manager.getRepository(EmailVerificationToken).create({
        user_id: user.id,
        purpose: EMAIL_VERIFICATION_PURPOSE,
        email_normalized: user.email_normalized,
        email_version: user.email_version,
        token_hash: digestVerificationToken(token),
        active_slot: 1,
        created_at: at,
        expires_at: new Date(at.getTime() + this.ttlMs()),
        consumed_at: null,
        revoked_at: null,
      }),
    );
    return { id: saved.id, token, expiresAt: saved.expires_at };
  }

  /** Revoca todo token no terminal del usuario (libera el slot activo). */
  private async revokeActiveTokens(
    manager: EntityManager,
    userId: number,
    at: Date,
    exceptId?: number,
  ): Promise<void> {
    await manager.getRepository(EmailVerificationToken).update(
      {
        user_id: userId,
        purpose: EMAIL_VERIFICATION_PURPOSE,
        consumed_at: IsNull(),
        revoked_at: IsNull(),
        ...(exceptId === undefined ? {} : { id: Not(exceptId) }),
      },
      { revoked_at: at, active_slot: null },
    );
  }

  /** Entrega tras el commit; si falla, revoca solo el token de este intento. */
  private async deliver(delivery: PendingDelivery | null): Promise<void> {
    if (!delivery) return;
    const url = buildVerificationUrl(
      this.configService.get('FRONTEND_URL'),
      delivery.token,
    );
    try {
      if (!url) throw new Error('FRONTEND_URL ausente o inválida.');
      await this.notificationsService.sendEmailVerification(
        delivery.email,
        delivery.nombre,
        url,
        delivery.expiresAt,
      );
    } catch {
      this.logger.error('No se pudo enviar el correo de verificación.');
      await this.tokenRepository
        .update(
          { id: delivery.tokenId, consumed_at: IsNull(), revoked_at: IsNull() },
          { revoked_at: this.now(), active_slot: null },
        )
        .catch(() =>
          this.logger.error('No se pudo revocar el token no entregado.'),
        );
    }
  }

  /**
   * Alta pública. Siempre resuelve sin revelar si el correo existía.
   * Lanza solo ante fallas de infraestructura (5xx), nunca por duplicado.
   */
  async register(input: RegisterInput): Promise<void> {
    const email = normalizeAccountEmail(input.email);
    const existing = await this.usuarioRepository.findOne({
      where: { email_normalized: email },
      loadEagerRelations: false,
    });
    if (existing) {
      // Igualar el costo dominante (bcrypt) sin tocar la cuenta existente.
      await bcrypt.hash(input.password, BCRYPT_ROUNDS);
      return;
    }
    const at = this.now();
    let delivery: PendingDelivery | null = null;
    try {
      delivery = await this.usuarioRepository.manager.transaction(
        async (manager) => {
          const persona = await manager.getRepository(Persona).save(
            manager.getRepository(Persona).create({
              nombre: input.nombre.trim(),
              apellido: input.apellido.trim(),
            }),
          );
          const usuarios = manager.getRepository(Usuario);
          // `password` en claro: el hook @BeforeInsert de Usuario lo hashea.
          const user = await usuarios.save(
            usuarios.create({
              email,
              email_normalized: email,
              password: input.password,
              persona_id: persona.id,
              rol_id: null,
              account_status: 'pending_email',
              activo: false,
              email_verified_at: null,
              email_version: 1,
              authz_version: 1,
              es_temporal: false,
            }),
          );
          const issued = await this.issueToken(manager, user, at);
          return {
            tokenId: issued.id,
            expiresAt: issued.expiresAt,
            email,
            nombre: persona.nombre,
            token: issued.token,
          };
        },
      );
    } catch (error) {
      // Carrera con otro registro del mismo correo: respuesta uniforme.
      if (isDuplicateEntry(error)) return;
      throw error;
    }
    await this.deliver(delivery);
  }

  /** Reenvío anónimo: no revela estado de la cuenta ni cuota agotada. */
  async resend(rawEmail: string): Promise<void> {
    let email: string;
    try {
      email = normalizeAccountEmail(rawEmail);
    } catch {
      return;
    }
    const found = await this.usuarioRepository.findOne({
      where: { email_normalized: email },
      loadEagerRelations: false,
    });
    if (!found || found.account_status !== 'pending_email') return;
    const at = this.now();
    let delivery: PendingDelivery | null = null;
    try {
      delivery = await this.usuariosService.withLockedUser(
        found.id,
        async (user, manager) => {
          if (
            user.account_status !== 'pending_email' ||
            user.email_verified_at !== null ||
            user.email_normalized !== email
          )
            return null;
          const tokens = manager.getRepository(EmailVerificationToken);
          const recent = await tokens.find({
            where: {
              user_id: user.id,
              purpose: EMAIL_VERIFICATION_PURPOSE,
              created_at: MoreThanOrEqual(new Date(at.getTime() - HOUR_MS)),
            },
            order: { created_at: 'DESC' },
          });
          if (recent.length >= RESEND_MAX_PER_HOUR) return null;
          if (
            recent[0] &&
            at.getTime() - recent[0].created_at.getTime() < RESEND_COOLDOWN_MS
          )
            return null;
          await this.revokeActiveTokens(manager, user.id, at);
          const issued = await this.issueToken(manager, user, at);
          const persona = await manager.getRepository(Persona).findOne({
            where: { id: user.persona_id },
            loadEagerRelations: false,
          });
          return {
            tokenId: issued.id,
            expiresAt: issued.expiresAt,
            email: user.email_normalized,
            nombre: persona?.nombre ?? '',
            token: issued.token,
          };
        },
      );
    } catch (error) {
      if (isDuplicateEntry(error)) return;
      throw error;
    }
    await this.deliver(delivery);
  }

  /** Confirma el correo (registro público). Rechazo genérico para cualquier token no válido. */
  async confirm(token: string): Promise<void> {
    await this.consumeAndActivate(token);
  }

  /**
   * V1-2a — Activación de una cuenta creada por un flujo administrativo: verifica el
   * correo Y define la contraseña elegida por el usuario, en la misma transacción.
   * `updatePassword` incrementa authz_version y revoca refresh/reset previos.
   */
  async activate(token: string, password: string): Promise<void> {
    if (typeof password !== 'string' || password.length < 8) {
      throw new BadRequestException(VERIFICATION_INVALID_MESSAGE);
    }
    // bcrypt fuera del bloqueo: no se retiene la fila del usuario durante el hash.
    const hash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    await this.consumeAndActivate(token, (userId, manager) =>
      this.usuariosService.updatePassword(userId, hash, manager),
    );
  }

  /** Consume el token, activa la cuenta y ejecuta `afterActivate` en el mismo commit. */
  private async consumeAndActivate(
    token: string,
    afterActivate?: (userId: number, manager: EntityManager) => Promise<void>,
  ): Promise<void> {
    if (typeof token !== 'string' || !token) {
      throw new BadRequestException(VERIFICATION_INVALID_MESSAGE);
    }
    const tokenHash = digestVerificationToken(token);
    // Descubrimiento sin bloqueo: la autoridad se revalida tras bloquear.
    const discovered = await this.tokenRepository.findOne({
      where: { token_hash: tokenHash, purpose: EMAIL_VERIFICATION_PURPOSE },
    });
    if (!discovered)
      throw new BadRequestException(VERIFICATION_INVALID_MESSAGE);
    const at = this.now();
    await this.usuariosService
      .withLockedUser(discovered.user_id, async (user, manager) => {
        const tokens = manager.getRepository(EmailVerificationToken);
        const record = await tokens.findOne({
          where: { id: discovered.id },
          lock: { mode: 'pessimistic_write' },
        });
        if (
          !record ||
          record.user_id !== user.id ||
          !crypto.timingSafeEqual(Buffer.from(record.token_hash), tokenHash) ||
          record.consumed_at !== null ||
          record.revoked_at !== null ||
          record.expires_at.getTime() <= at.getTime() ||
          record.email_normalized !== user.email_normalized ||
          record.email_version !== user.email_version ||
          // La verificación nunca rehabilita suspended/disabled.
          user.account_status !== 'pending_email'
        ) {
          throw new BadRequestException(VERIFICATION_INVALID_MESSAGE);
        }
        const consumed = await tokens.update(
          { id: record.id, consumed_at: IsNull(), revoked_at: IsNull() },
          { consumed_at: at, active_slot: null },
        );
        if (consumed.affected !== 1) {
          throw new BadRequestException(VERIFICATION_INVALID_MESSAGE);
        }
        await this.revokeActiveTokens(manager, user.id, at, record.id);
        const activated = await manager
          .getRepository(Usuario)
          .update(
            { id: user.id, account_status: 'pending_email' },
            { account_status: 'active', activo: true, email_verified_at: at },
          );
        if (activated.affected !== 1) {
          throw new BadRequestException(VERIFICATION_INVALID_MESSAGE);
        }
        if (afterActivate) await afterActivate(user.id, manager);
      })
      .catch((error) => {
        if (error instanceof BadRequestException) throw error;
        // Usuario inexistente u otra condición de dominio: rechazo genérico.
        if ((error as { status?: number })?.status === 404)
          throw new BadRequestException(VERIFICATION_INVALID_MESSAGE);
        throw error;
      });
  }
}
