/**
 * OD-006-G11 (V1-1) — Runner de seeds de catálogos. Sin ejecución automática.
 *
 * - No lo importa AppModule ni ningún módulo: solo se ejecuta a mano.
 * - Por defecto `--dry-run`: imprime el plan SIN conectar a MySQL.
 * - `--apply --database=<base> --confirm=<base>`: exige escribir dos veces el nombre de la
 *   base destino y lo compara con DATABASE() real.
 * - Credenciales solo por variables del proceso SEED_DB_HOST/PORT/USER/PASSWORD. NO lee
 *   api/.env, para no apuntar por error a la base de desarrollo.
 * - Preflight antes de escribir: base, sesión UTC, tablas de catálogo y migraciones 04/05.
 * - Todo el DML en UNA transacción: si algo falla, ROLLBACK. Verificación posterior de
 *   conteos y de staff_future sin permisos antes del COMMIT.
 *
 * Uso (desde sistema-odontologico/api, tras `npm run build`):
 *   node dist/database/seeds/run-seeds.js --dry-run
 *   SEED_DB_USER=... SEED_DB_PASSWORD=... node dist/database/seeds/run-seeds.js \
 *     --apply --database=odontologia_api_test --confirm=odontologia_api_test
 */
import {
  ROLES_WITHOUT_PERMISSIONS,
  SEED_CATALOG,
  buildSeedPlan,
  type SeedCatalog,
  type SeedStatement,
} from './roles.seed';
import {
  resolveMysqlPoolExtraOptions,
  resolveMysqlSslOption,
  type MysqlPoolExtraOptions,
  type VerifiedTlsOptions,
} from '../mysql-connection.options';
import { createUtcMysqlDriver } from '../utc-mysql-driver';

export interface SeedExecutor {
  query(sql: string, params?: readonly unknown[]): Promise<unknown>;
}
export interface SeedConnection extends SeedExecutor {
  close(): Promise<void>;
}
export interface SeedConnectionConfig {
  host: string;
  port: number;
  username: string;
  password: string;
  database: string;
  ssl?: VerifiedTlsOptions;
  extra?: MysqlPoolExtraOptions;
}
export type SeedConnector = (
  config: SeedConnectionConfig,
) => Promise<SeedConnection>;

export interface SeedRunOptions {
  mode: 'dry-run' | 'apply';
  database?: string;
}

export interface SeedReport {
  mode: 'dry-run' | 'apply';
  database?: string;
  planned: number;
  inserted: string[];
  existing: string[];
}

export const CATALOG_TABLES = [
  'platform_roles',
  'clinic_roles',
  'clinic_permissions',
  'clinic_role_permissions',
] as const;

export const REQUIRED_MIGRATIONS = [
  'PlatformRoles1800000000004',
  'ClinicsAndRoles1800000000005',
] as const;

const DB_NAME_PATTERN = /^[A-Za-z0-9_]+$/;

export function parseSeedArgs(argv: readonly string[]): SeedRunOptions {
  const allowed = /^--(dry-run|apply|database=.+|confirm=.+)$/;
  for (const arg of argv) {
    if (!allowed.test(arg)) throw new Error(`Argumento no reconocido: ${arg}`);
  }
  const apply = argv.includes('--apply');
  if (apply && argv.includes('--dry-run'))
    throw new Error('Use --dry-run o --apply, no ambos.');
  if (!apply) return { mode: 'dry-run' };
  const value = (name: string) =>
    argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
  const database = value('database');
  const confirm = value('confirm');
  if (!database || !confirm)
    throw new Error('--apply exige --database=<base> y --confirm=<base>.');
  if (database !== confirm)
    throw new Error('--database y --confirm no coinciden.');
  if (!DB_NAME_PATTERN.test(database))
    throw new Error(`Nombre de base no permitido: ${database}`);
  return { mode: 'apply', database };
}

export function connectionConfigFromEnv(
  env: NodeJS.ProcessEnv,
  database: string,
): SeedConnectionConfig {
  const user = env.SEED_DB_USER;
  const password = env.SEED_DB_PASSWORD;
  if (!user || !password)
    throw new Error('Faltan SEED_DB_USER / SEED_DB_PASSWORD en el entorno.');
  if (user === 'root') throw new Error('root no está permitido para seeds.');
  const port = Number(env.SEED_DB_PORT ?? 3306);
  if (!Number.isInteger(port) || port <= 0)
    throw new Error('SEED_DB_PORT inválido.');
  const host = (env.SEED_DB_HOST ?? '127.0.0.1').trim() || '127.0.0.1';
  const ssl = resolveMysqlSslOption({
    DB_HOST: host,
    DB_SSL: env.SEED_DB_SSL ?? env.DB_SSL,
    DB_SSL_CA_FILE: env.SEED_DB_SSL_CA_FILE ?? env.DB_SSL_CA_FILE,
  });
  const extra = resolveMysqlPoolExtraOptions(
    {
      DB_POOL_IDLE_TIMEOUT_MS: env.DB_POOL_IDLE_TIMEOUT_MS,
      DB_CONNECT_TIMEOUT_MS: env.DB_CONNECT_TIMEOUT_MS,
    },
    1,
  );
  return {
    host,
    port,
    username: user,
    password,
    database,
    ...(ssl ? { ssl } : {}),
    extra,
  };
}

function firstRow(result: unknown): Record<string, unknown> | null {
  if (!Array.isArray(result) || result.length !== 1) return null;
  const row: unknown = result[0];
  return typeof row === 'object' && row !== null
    ? (row as Record<string, unknown>)
    : null;
}

function readCount(result: unknown): number | null {
  const raw = firstRow(result)?.total;
  if (typeof raw === 'number' && Number.isInteger(raw)) return raw;
  if (typeof raw === 'string' && /^\d+$/.test(raw)) return Number(raw);
  return null;
}

function affectedRows(result: unknown): number | null {
  const rows: unknown[] | null = Array.isArray(result) ? result : null;
  const candidate: unknown = rows ? (rows[1] ?? rows[0]) : result;
  if (typeof candidate === 'object' && candidate !== null) {
    const n = (candidate as { affectedRows?: unknown }).affectedRows;
    if (typeof n === 'number') return n;
  }
  return null;
}

const placeholders = (n: number) => Array(n).fill('?').join(', ');

/** Preflight sin escrituras. Lanza si el destino no es el esperado. */
export async function preflight(
  db: SeedExecutor,
  database: string,
): Promise<void> {
  await db.query("SET time_zone = '+00:00'");
  const ctx = firstRow(
    await db.query('SELECT DATABASE() AS db, @@session.time_zone AS tz'),
  );
  if (!ctx || ctx.db !== database)
    throw new Error(
      `Base conectada (${String(ctx?.db)}) distinta de la confirmada (${database}).`,
    );
  if (ctx.tz !== '+00:00') throw new Error('La sesión no quedó en UTC.');
  const tables = readCount(
    await db.query(
      'SELECT COUNT(*) AS total FROM information_schema.tables ' +
        `WHERE table_schema = DATABASE() AND table_name IN (${placeholders(CATALOG_TABLES.length)})`,
      CATALOG_TABLES,
    ),
  );
  if (tables !== CATALOG_TABLES.length)
    throw new Error('Faltan tablas de catálogo (migraciones 04/05).');
  const migrations = readCount(
    await db.query(
      `SELECT COUNT(*) AS total FROM migrations WHERE name IN (${placeholders(REQUIRED_MIGRATIONS.length)})`,
      REQUIRED_MIGRATIONS,
    ),
  );
  if (migrations !== REQUIRED_MIGRATIONS.length)
    throw new Error('Las migraciones 04 y 05 no están registradas.');
}

/** Verifica, dentro de la transacción, que el catálogo quedó completo y staff sin permisos. */
export async function verifyCatalog(
  db: SeedExecutor,
  catalog: SeedCatalog,
): Promise<void> {
  const groups: Array<[string, string[]]> = [
    ['platform_roles', catalog.platformRoles.map((e) => e.code)],
    ['clinic_roles', catalog.clinicRoles.map((e) => e.code)],
    ['clinic_permissions', catalog.clinicPermissions.map((e) => e.code)],
  ];
  for (const [table, codes] of groups) {
    const n = readCount(
      await db.query(
        `SELECT COUNT(*) AS total FROM \`${table}\` WHERE \`code\` IN (${placeholders(codes.length)})`,
        codes,
      ),
    );
    if (n !== codes.length)
      throw new Error(
        `Verificación fallida en ${table}: ${n}/${codes.length}.`,
      );
  }
  for (const a of catalog.clinicRolePermissions) {
    const n = readCount(
      await db.query(
        'SELECT COUNT(*) AS total FROM `clinic_role_permissions` x ' +
          'JOIN `clinic_roles` r ON r.`id` = x.`role_id` ' +
          'JOIN `clinic_permissions` p ON p.`id` = x.`permission_id` ' +
          'WHERE r.`code` = ? AND p.`code` = ?',
        [a.role, a.permission],
      ),
    );
    if (n !== 1)
      throw new Error(`Verificación fallida: ${a.role}->${a.permission}.`);
  }
  for (const role of ROLES_WITHOUT_PERMISSIONS) {
    const n = readCount(
      await db.query(
        'SELECT COUNT(*) AS total FROM `clinic_role_permissions` x ' +
          'JOIN `clinic_roles` r ON r.`id` = x.`role_id` WHERE r.`code` = ?',
        [role],
      ),
    );
    if (n !== 0)
      throw new Error(`El rol reservado ${role} tiene permisos asignados.`);
  }
}

/**
 * Roles cuyos permisos ya administra la plataforma (tienen un `role.updated` auditado).
 * El seed no vuelve a tocar sus permisos: si no, repondría los que se quitaron.
 */
export async function rolesManagedByPlatform(
  db: SeedExecutor,
): Promise<string[]> {
  const audit = readCount(
    await db.query(
      'SELECT COUNT(*) AS total FROM information_schema.tables ' +
        'WHERE table_schema = DATABASE() AND table_name = ?',
      ['security_events'],
    ),
  );
  if (!audit) return [];
  const rows = await db.query(
    'SELECT DISTINCT JSON_UNQUOTE(JSON_EXTRACT(`details`, ?)) AS role ' +
      "FROM `security_events` WHERE `event_type` = 'role.updated'",
    ['$.role'],
  );
  return (Array.isArray(rows) ? (rows as Array<{ role?: unknown }>) : [])
    .map((r) => r.role)
    .filter((r): r is string => typeof r === 'string');
}

/** Aplica el plan en una transacción. Devuelve claves insertadas y ya existentes. */
export async function applySeedPlan(
  db: SeedExecutor,
  plan: readonly SeedStatement[],
  catalog: SeedCatalog,
): Promise<{ inserted: string[]; existing: string[] }> {
  const inserted: string[] = [];
  const existing: string[] = [];
  await db.query('START TRANSACTION');
  try {
    for (const s of plan) {
      const rows = affectedRows(await db.query(s.sql, s.params));
      if (rows === 1) inserted.push(`${s.table}:${s.key}`);
      else if (rows === 0) existing.push(`${s.table}:${s.key}`);
      else
        throw new Error(
          `Resultado inesperado en ${s.table}:${s.key} (${String(rows)}).`,
        );
    }
    await verifyCatalog(db, catalog);
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  }
  return { inserted, existing };
}

export const typeormConnector: SeedConnector = async (config) => {
  // Import diferido: el dry-run y las pruebas no cargan el driver.
  const { DataSource } = await import('typeorm');
  const ds = new DataSource({
    type: 'mysql',
    connectorPackage: 'mysql2',
    driver: createUtcMysqlDriver(),
    host: config.host,
    port: config.port,
    username: config.username,
    password: config.password,
    database: config.database,
    charset: 'utf8mb4',
    timezone: 'Z',
    ...(config.ssl ? { ssl: config.ssl } : {}),
    ...(config.extra ? { extra: config.extra } : {}),
    entities: [],
    migrations: [],
    synchronize: false,
    migrationsRun: false,
  });
  await ds.initialize();
  const qr = ds.createQueryRunner();
  await qr.connect();
  return {
    query: (sql, params) => qr.query(sql, params as unknown[]),
    close: async () => {
      await qr.release();
      await ds.destroy();
    },
  };
};

export async function runSeeds(
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  connector: SeedConnector = typeormConnector,
  log: (line: string) => void = console.log,
): Promise<SeedReport> {
  const options = parseSeedArgs(argv);
  const plan = buildSeedPlan(SEED_CATALOG);
  if (options.mode === 'dry-run') {
    log(`dry-run: ${plan.length} sentencias, sin conexión a MySQL.`);
    for (const s of plan) log(`  ${s.table}: ${s.key}`);
    return {
      mode: 'dry-run',
      planned: plan.length,
      inserted: [],
      existing: [],
    };
  }
  const database = options.database!;
  const conn = await connector(connectionConfigFromEnv(env, database));
  try {
    await preflight(conn, database);
    const managed = await rolesManagedByPlatform(conn);
    const catalog: SeedCatalog = {
      ...SEED_CATALOG,
      clinicRolePermissions: SEED_CATALOG.clinicRolePermissions.filter(
        (a) => !managed.includes(a.role),
      ),
    };
    if (managed.length)
      log(`permisos sin cambios (administrados): ${managed.join(', ')}`);
    const { inserted, existing } = await applySeedPlan(
      conn,
      buildSeedPlan(catalog),
      catalog,
    );
    log(
      `apply en ${database}: ${inserted.length} insertadas, ${existing.length} ya existentes.`,
    );
    return {
      mode: 'apply',
      database,
      planned: plan.length,
      inserted,
      existing,
    };
  } finally {
    await conn.close();
  }
}

if (require.main === module) {
  runSeeds(process.argv.slice(2), process.env).catch((error: Error) => {
    console.error(`Seeds abortados: ${error.message}`);
    process.exit(1);
  });
}
