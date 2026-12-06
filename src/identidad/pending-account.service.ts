/**
 * OD-006 V1-2a (ACCOUNT-ACTIVATION) — Cuenta pendiente creada por el operador.
 *
 * - Crea Persona + Usuario `pending_email` + token de verificación, en UNA transacción.
 * - La contraseña almacenada es un hash bcrypt de 32 bytes aleatorios que nadie
 *   conoce: la cuenta no puede iniciar sesión hasta que el usuario define su propia
 *   contraseña en /auth/account/activate. Nunca hay contraseña predeterminada.
 * - NO asigna roles, rol global, membresías ni platform_admin (eso es V1-2 aparte).
 * - Nunca duplica: si el correo ya existe, se rechaza sin cambios.
 * - El correo se envía DESPUÉS del commit y SOLO a un buzón local (loopback). Si el
 *   envío falla, se revoca ese token y se puede reenviar (`resend`).
 * - Ni el token ni el enlace se imprimen ni se registran.
 * - No depende del registro público (que sigue cerrado).
 */
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import type { BootstrapExecutor } from './platform-admin-bootstrap.service';
import { normalizeBootstrapEmail } from './platform-admin-bootstrap.service';
import {
  buildVerificationUrl,
  digestVerificationToken,
} from './email-verification.service';
import { accountActivationEmail } from '../common/notifications/templates/email-templates';

export type PendingAccountMode = 'dry-run' | 'create' | 'resend';

export interface PendingAccountOptions {
  mode: PendingAccountMode;
  email: string;
  nombre?: string;
  apellido?: string;
  database?: string;
}

export interface ActivationMailer {
  send(mail: {
    to: string;
    subject: string;
    html: string;
    text: string;
  }): Promise<void>;
}

export interface PendingAccountDeps {
  mailer: ActivationMailer;
  frontendUrl: string;
  ttlMinutes?: number;
  now?: () => Date;
  generateToken?: () => string;
  log: (line: string) => void;
}

export interface PendingAccountResult {
  outcome: 'planned' | 'created' | 'resent';
  userId?: number;
  mailed?: boolean;
}

export const PENDING_ACCOUNT_REQUIRED_TABLES = [
  'usuarios',
  'personas',
  'email_verification_tokens',
] as const;
export const PENDING_ACCOUNT_REQUIRED_MIGRATION =
  'EmailVerification1800000000003';
export const DEFAULT_ACTIVATION_TTL_MINUTES = 24 * 60;

export const PENDING_ACCOUNT_ERRORS = Object.freeze({
  exists: 'Ya existe una cuenta con ese correo: no se crea otra.',
  noUser: 'No existe una cuenta con ese correo.',
  notPending: 'La cuenta no está pendiente de activación.',
  noUrl: 'Falta o es inválida la URL del frontend (BOOTSTRAP_FRONTEND_URL).',
});

export class PendingAccountRejected extends Error {}

const DB_NAME_PATTERN = /^[A-Za-z0-9_]+$/;

function cleanName(raw: string | undefined, field: string): string {
  const v = (raw ?? '').trim();
  if (!v || v.length > 100)
    throw new Error(`--${field} es obligatorio (1 a 100 caracteres).`);
  return v;
}

export function parsePendingAccountArgs(
  argv: readonly string[],
): PendingAccountOptions {
  const allowed =
    /^--(dry-run|create|resend|email=.+|nombre=.+|apellido=.+|database=.+|confirm=.+)$/;
  for (const arg of argv) {
    if (!allowed.test(arg)) throw new Error(`Argumento no reconocido: ${arg}`);
  }
  const value = (name: string) =>
    argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
  const modes = (['dry-run', 'create', 'resend'] as const).filter((m) =>
    argv.includes(`--${m}`),
  );
  if (modes.length > 1) throw new Error('Use un solo modo.');
  const mode: PendingAccountMode = modes[0] ?? 'dry-run';
  const rawEmail = value('email');
  if (!rawEmail) throw new Error('Falta --email=<correo>.');
  const email = normalizeBootstrapEmail(rawEmail);
  const options: PendingAccountOptions = { mode, email };
  if (mode !== 'resend') {
    options.nombre = cleanName(value('nombre'), 'nombre');
    options.apellido = cleanName(value('apellido'), 'apellido');
  }
  if (mode === 'dry-run') return options;
  const database = value('database');
  const confirm = value('confirm');
  if (!database || !confirm)
    throw new Error(`--${mode} exige --database=<base> y --confirm=<base>.`);
  if (database !== confirm)
    throw new Error('--database y --confirm no coinciden.');
  if (!DB_NAME_PATTERN.test(database))
    throw new Error(`Nombre de base no permitido: ${database}`);
  return { ...options, database };
}

function rows(result: unknown): Record<string, unknown>[] {
  return Array.isArray(result)
    ? result.filter(
        (r): r is Record<string, unknown> =>
          typeof r === 'object' && r !== null,
      )
    : [];
}

function toInt(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isInteger(raw)) return raw;
  if (typeof raw === 'string' && /^\d+$/.test(raw)) return Number(raw);
  return null;
}

function header(result: unknown): {
  insertId: number | null;
  affected: number | null;
} {
  const list: unknown[] | null = Array.isArray(result) ? result : null;
  const candidate: unknown = list ? (list[1] ?? list[0]) : result;
  if (typeof candidate !== 'object' || candidate === null)
    return { insertId: null, affected: null };
  const c = candidate as { insertId?: unknown; affectedRows?: unknown };
  return {
    insertId: toInt(c.insertId),
    affected: typeof c.affectedRows === 'number' ? c.affectedRows : null,
  };
}

const placeholders = (n: number) => Array(n).fill('?').join(', ');

async function preflight(
  db: BootstrapExecutor,
  database: string,
): Promise<void> {
  await db.query("SET time_zone = '+00:00'");
  const [ctx] = rows(
    await db.query('SELECT DATABASE() AS db, @@session.time_zone AS tz'),
  );
  if (!ctx || ctx.db !== database)
    throw new Error(
      `Base conectada (${String(ctx?.db)}) distinta de la confirmada (${database}).`,
    );
  if (ctx.tz !== '+00:00') throw new Error('La sesión no quedó en UTC.');
  const [tables] = rows(
    await db.query(
      'SELECT COUNT(*) AS total FROM information_schema.tables ' +
        `WHERE table_schema = DATABASE() AND table_name IN (${placeholders(PENDING_ACCOUNT_REQUIRED_TABLES.length)})`,
      PENDING_ACCOUNT_REQUIRED_TABLES,
    ),
  );
  if (toInt(tables?.total) !== PENDING_ACCOUNT_REQUIRED_TABLES.length)
    throw new Error('Faltan tablas de identidad (migraciones 01–03).');
  const [migration] = rows(
    await db.query('SELECT COUNT(*) AS total FROM migrations WHERE name = ?', [
      PENDING_ACCOUNT_REQUIRED_MIGRATION,
    ]),
  );
  if (toInt(migration?.total) !== 1)
    throw new Error('La migración 03 no está registrada.');
}

const defaultToken = () => crypto.randomBytes(32).toString('base64url');

async function insertToken(
  db: BootstrapExecutor,
  userId: number,
  email: string,
  emailVersion: number,
  token: string,
  at: Date,
  ttlMinutes: number,
): Promise<{ id: number; expiresAt: Date }> {
  const expiresAt = new Date(at.getTime() + ttlMinutes * 60 * 1000);
  const res = header(
    await db.query(
      'INSERT INTO email_verification_tokens ' +
        '(user_id, purpose, email_normalized, email_version, token_hash, active_slot, created_at, expires_at) ' +
        "VALUES (?, 'email_verification', ?, ?, ?, 1, ?, ?)",
      [
        userId,
        email,
        emailVersion,
        digestVerificationToken(token),
        at,
        expiresAt,
      ],
    ),
  );
  if (res.insertId === null || res.affected !== 1)
    throw new Error('El token no se insertó.');
  return { id: res.insertId, expiresAt };
}

export async function runPendingAccount(
  db: BootstrapExecutor,
  options: PendingAccountOptions,
  deps: PendingAccountDeps,
): Promise<PendingAccountResult> {
  if (options.mode === 'dry-run') return { outcome: 'planned' };
  const database = options.database!;
  const ttl = Math.min(
    24 * 60,
    Math.max(5, deps.ttlMinutes ?? DEFAULT_ACTIVATION_TTL_MINUTES),
  );
  const now = deps.now ?? (() => new Date());
  const token = (deps.generateToken ?? defaultToken)();
  const url = buildVerificationUrl(deps.frontendUrl, token, 'activar-cuenta');
  if (!url) throw new Error(PENDING_ACCOUNT_ERRORS.noUrl);
  await preflight(db, database);

  const at = now();
  let issued: {
    userId: number;
    tokenId: number;
    expiresAt: Date;
    nombre: string;
  };
  // Hash de una contraseña aleatoria descartada: la cuenta no es usable hasta activarse.
  const unusableHash =
    options.mode === 'create'
      ? await bcrypt.hash(crypto.randomBytes(32).toString('base64url'), 10)
      : '';

  await db.query('START TRANSACTION');
  try {
    const [existing] = rows(
      await db.query(
        'SELECT u.id, u.account_status, u.email_version, p.nombre ' +
          'FROM usuarios u JOIN personas p ON p.id = u.persona_id ' +
          'WHERE u.email_normalized = ? FOR UPDATE',
        [options.email],
      ),
    );
    if (options.mode === 'create') {
      if (existing)
        throw new PendingAccountRejected(PENDING_ACCOUNT_ERRORS.exists);
      const persona = header(
        await db.query(
          'INSERT INTO personas (nombre, apellido) VALUES (?, ?)',
          [options.nombre, options.apellido],
        ),
      );
      if (persona.insertId === null)
        throw new Error('La persona no se insertó.');
      const user = header(
        await db.query(
          'INSERT INTO usuarios (email, email_normalized, password, persona_id, rol_id, ' +
            'account_status, activo, email_verified_at, email_version, authz_version, es_temporal) ' +
            "VALUES (?, ?, ?, ?, NULL, 'pending_email', 0, NULL, 1, 1, 0)",
          [options.email, options.email, unusableHash, persona.insertId],
        ),
      );
      if (user.insertId === null) throw new Error('El usuario no se insertó.');
      const t = await insertToken(
        db,
        user.insertId,
        options.email,
        1,
        token,
        at,
        ttl,
      );
      issued = {
        userId: user.insertId,
        tokenId: t.id,
        expiresAt: t.expiresAt,
        nombre: options.nombre!,
      };
    } else {
      if (!existing)
        throw new PendingAccountRejected(PENDING_ACCOUNT_ERRORS.noUser);
      if (existing.account_status !== 'pending_email')
        throw new PendingAccountRejected(PENDING_ACCOUNT_ERRORS.notPending);
      const userId = toInt(existing.id)!;
      const version = toInt(existing.email_version) ?? 1;
      await db.query(
        'UPDATE email_verification_tokens SET revoked_at = ?, active_slot = NULL ' +
          'WHERE user_id = ? AND consumed_at IS NULL AND revoked_at IS NULL',
        [at, userId],
      );
      const t = await insertToken(
        db,
        userId,
        options.email,
        version,
        token,
        at,
        ttl,
      );
      issued = {
        userId,
        tokenId: t.id,
        expiresAt: t.expiresAt,
        nombre: typeof existing.nombre === 'string' ? existing.nombre : '',
      };
    }
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  }

  const outcome = options.mode === 'create' ? 'created' : 'resent';
  deps.log(
    JSON.stringify({
      event: `account.activation.${outcome}`,
      user_id: issued.userId,
      database,
      expires_at: issued.expiresAt.toISOString(),
    }),
  );
  const mail = accountActivationEmail({
    recipientName: issued.nombre,
    activationUrl: url,
    expiresAt: issued.expiresAt,
  });
  try {
    await deps.mailer.send({ to: options.email, ...mail });
    return { outcome, userId: issued.userId, mailed: true };
  } catch {
    // Nunca se registra el error crudo (podría incluir el cuerpo con el enlace).
    await db.query(
      'UPDATE email_verification_tokens SET revoked_at = ?, active_slot = NULL ' +
        'WHERE id = ? AND consumed_at IS NULL AND revoked_at IS NULL',
      [now(), issued.tokenId],
    );
    deps.log(
      JSON.stringify({
        event: 'account.activation.mail_failed',
        user_id: issued.userId,
        token: 'revoked',
      }),
    );
    return { outcome, userId: issued.userId, mailed: false };
  }
}
