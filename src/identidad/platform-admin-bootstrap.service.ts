/**
 * OD-006 V1-2 (PLAT-BOOT, decisión B1) — Asignación del PRIMER `platform_admin`.
 *
 * Única vía prevista para el primer administrador de plataforma (propuesta de
 * enmienda R-L3-16). No es seed, ni endpoint HTTP, ni se ejecuta al arrancar.
 *
 * - Nunca crea cuentas ni contraseñas: exige un usuario EXISTENTE, `active` y con
 *   correo verificado.
 * - Solo actúa si hay CERO `platform_admin` activos. Si ya hay uno, sale sin cambios
 *   (idempotente; no sirve como puerta trasera para crear más).
 * - Una asignación previa revocada no se reactiva aquí (R-L3-03: es otra operación).
 * - Transacción única: bloquea el rol del catálogo (serializa ejecuciones
 *   concurrentes) y el usuario; inserta la asignación `active` e incrementa
 *   `usuarios.authz_version` (el JWT previo del usuario queda rechazado).
 * - Auditoría: una línea JSON con ids, base e instante. Sin correo, contraseñas ni
 *   tokens. (`security_events` llegará con G08a.)
 */

export interface BootstrapExecutor {
  query(sql: string, params?: readonly unknown[]): Promise<unknown>;
}

export type BootstrapMode = 'dry-run' | 'check' | 'apply';

export interface BootstrapOptions {
  mode: BootstrapMode;
  email: string;
  database?: string;
}

export type BootstrapOutcome =
  | 'planned'
  | 'eligible'
  | 'assigned'
  | 'already_bootstrapped';

export interface BootstrapResult {
  outcome: BootstrapOutcome;
  userId?: number;
  roleId?: number;
}

export const PLATFORM_ADMIN_CODE = 'platform_admin' as const;
export const BOOTSTRAP_REQUIRED_TABLES = [
  'usuarios',
  'platform_roles',
  'user_platform_roles',
] as const;
export const BOOTSTRAP_REQUIRED_MIGRATION = 'PlatformRoles1800000000004';

const DB_NAME_PATTERN = /^[A-Za-z0-9_]+$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Mensajes de rechazo: sin datos personales, aptos para consola y log. */
export const BOOTSTRAP_ERRORS = Object.freeze({
  noRole:
    'El catálogo no tiene el rol platform_admin: aplicar antes los seeds de V1-1.',
  noUser: 'No existe un usuario con ese correo.',
  notActive: 'El usuario no está activo (account_status distinto de active).',
  notVerified: 'El usuario no tiene el correo verificado.',
  revokedAssignment:
    'El usuario tiene una asignación platform_admin revocada: reactivarla es otra operación autorizada.',
  versionRace: 'El usuario cambió durante la operación; no se aplicó nada.',
});

export class BootstrapRejected extends Error {}

/** Normalización idéntica a la de cuentas: trim + minúsculas, sin quitar `+` ni puntos. */
export function normalizeBootstrapEmail(raw: string): string {
  const email = raw.trim().toLowerCase();
  if (
    !/^[\x21-\x7e]+$/.test(email) ||
    email.length > 255 ||
    !EMAIL_PATTERN.test(email)
  )
    throw new Error('Correo inválido.');
  return email;
}

export function parseBootstrapArgs(argv: readonly string[]): BootstrapOptions {
  const allowed = /^--(dry-run|check|apply|email=.+|database=.+|confirm=.+)$/;
  for (const arg of argv) {
    if (!allowed.test(arg)) throw new Error(`Argumento no reconocido: ${arg}`);
  }
  const value = (name: string) =>
    argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
  const modes = (['dry-run', 'check', 'apply'] as const).filter((m) =>
    argv.includes(`--${m}`),
  );
  if (modes.length > 1) throw new Error('Use un solo modo.');
  const mode: BootstrapMode = modes[0] ?? 'dry-run';
  const rawEmail = value('email');
  if (!rawEmail) throw new Error('Falta --email=<correo>.');
  const email = normalizeBootstrapEmail(rawEmail);
  if (mode === 'dry-run') return { mode, email };
  const database = value('database');
  const confirm = value('confirm');
  if (!database || !confirm)
    throw new Error(`--${mode} exige --database=<base> y --confirm=<base>.`);
  if (database !== confirm)
    throw new Error('--database y --confirm no coinciden.');
  if (!DB_NAME_PATTERN.test(database))
    throw new Error(`Nombre de base no permitido: ${database}`);
  return { mode, email, database };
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

function affected(result: unknown): number | null {
  const list: unknown[] | null = Array.isArray(result) ? result : null;
  const candidate: unknown = list ? (list[1] ?? list[0]) : result;
  if (typeof candidate === 'object' && candidate !== null) {
    const n = (candidate as { affectedRows?: unknown }).affectedRows;
    if (typeof n === 'number') return n;
  }
  return null;
}

const placeholders = (n: number) => Array(n).fill('?').join(', ');

/** Preflight sin escrituras: base real, sesión UTC, tablas y migración 04. */
export async function bootstrapPreflight(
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
        `WHERE table_schema = DATABASE() AND table_name IN (${placeholders(BOOTSTRAP_REQUIRED_TABLES.length)})`,
      BOOTSTRAP_REQUIRED_TABLES,
    ),
  );
  if (toInt(tables?.total) !== BOOTSTRAP_REQUIRED_TABLES.length)
    throw new Error('Faltan tablas de plataforma (migración 04).');
  const [migration] = rows(
    await db.query('SELECT COUNT(*) AS total FROM migrations WHERE name = ?', [
      BOOTSTRAP_REQUIRED_MIGRATION,
    ]),
  );
  if (toInt(migration?.total) !== 1)
    throw new Error('La migración 04 no está registrada.');
}

interface Evaluation {
  roleId: number;
  activeAdmins: number;
  user?: { id: number; authzVersion: number };
}

/**
 * Evalúa elegibilidad. Con `lock`, bloquea rol y usuario (FOR UPDATE) dentro de la
 * transacción del llamador. Lanza BootstrapRejected si el usuario no es elegible.
 */
async function evaluate(
  db: BootstrapExecutor,
  email: string,
  lock: boolean,
): Promise<Evaluation> {
  const forUpdate = lock ? ' FOR UPDATE' : '';
  const [role] = rows(
    await db.query(`SELECT id FROM platform_roles WHERE code = ?${forUpdate}`, [
      PLATFORM_ADMIN_CODE,
    ]),
  );
  const roleId = toInt(role?.id);
  if (roleId === null) throw new BootstrapRejected(BOOTSTRAP_ERRORS.noRole);
  const [admins] = rows(
    await db.query(
      'SELECT COUNT(*) AS total FROM user_platform_roles ' +
        "WHERE role_id = ? AND status = 'active'",
      [roleId],
    ),
  );
  const activeAdmins = toInt(admins?.total) ?? Number.NaN;
  if (!Number.isInteger(activeAdmins))
    throw new Error('Conteo de administradores ilegible.');
  if (activeAdmins > 0) return { roleId, activeAdmins };
  const [user] = rows(
    await db.query(
      'SELECT id, account_status, email_verified_at, authz_version ' +
        `FROM usuarios WHERE email_normalized = ?${forUpdate}`,
      [email],
    ),
  );
  const userId = toInt(user?.id);
  if (!user || userId === null)
    throw new BootstrapRejected(BOOTSTRAP_ERRORS.noUser);
  if (user.account_status !== 'active')
    throw new BootstrapRejected(BOOTSTRAP_ERRORS.notActive);
  if (user.email_verified_at === null || user.email_verified_at === undefined)
    throw new BootstrapRejected(BOOTSTRAP_ERRORS.notVerified);
  const authzVersion = toInt(user.authz_version);
  if (authzVersion === null) throw new Error('authz_version ilegible.');
  const [previous] = rows(
    await db.query(
      'SELECT COUNT(*) AS total FROM user_platform_roles WHERE user_id = ? AND role_id = ?',
      [userId, roleId],
    ),
  );
  if (toInt(previous?.total) !== 0)
    throw new BootstrapRejected(BOOTSTRAP_ERRORS.revokedAssignment);
  return { roleId, activeAdmins, user: { id: userId, authzVersion } };
}

export interface BootstrapDeps {
  /** Pide al operador que escriba el correo; true solo si coincide exactamente. */
  confirmEmail: (email: string) => Promise<boolean>;
  audit: (line: string) => void;
  now?: () => Date;
}

/** Ejecuta check/apply sobre una conexión ya validada por preflight. */
export async function runBootstrap(
  db: BootstrapExecutor,
  options: BootstrapOptions,
  deps: BootstrapDeps,
): Promise<BootstrapResult> {
  if (options.mode === 'dry-run') return { outcome: 'planned' };
  const database = options.database!;
  await bootstrapPreflight(db, database);

  if (options.mode === 'check') {
    const e = await evaluate(db, options.email, false);
    return e.activeAdmins > 0
      ? { outcome: 'already_bootstrapped', roleId: e.roleId }
      : { outcome: 'eligible', roleId: e.roleId, userId: e.user!.id };
  }

  // Confirmación humana ANTES de abrir la transacción (no se retienen bloqueos).
  if (!(await deps.confirmEmail(options.email)))
    throw new Error('Confirmación del correo no coincide; no se aplicó nada.');

  await db.query('START TRANSACTION');
  try {
    const e = await evaluate(db, options.email, true);
    if (e.activeAdmins > 0) {
      await db.query('ROLLBACK');
      return { outcome: 'already_bootstrapped', roleId: e.roleId };
    }
    const user = e.user!;
    const inserted = affected(
      await db.query(
        'INSERT INTO user_platform_roles (user_id, role_id, status, revoked_at, version) ' +
          "VALUES (?, ?, 'active', NULL, 1)",
        [user.id, e.roleId],
      ),
    );
    if (inserted !== 1) throw new Error('La asignación no se insertó.');
    const bumped = affected(
      await db.query(
        'UPDATE usuarios SET authz_version = authz_version + 1 ' +
          'WHERE id = ? AND authz_version = ?',
        [user.id, user.authzVersion],
      ),
    );
    if (bumped !== 1) throw new BootstrapRejected(BOOTSTRAP_ERRORS.versionRace);
    await db.query('COMMIT');
    deps.audit(
      JSON.stringify({
        event: 'platform_admin.bootstrap',
        result: 'assigned',
        user_id: user.id,
        role_id: e.roleId,
        database,
        at: (deps.now ?? (() => new Date()))().toISOString(),
      }),
    );
    return { outcome: 'assigned', userId: user.id, roleId: e.roleId };
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  }
}
