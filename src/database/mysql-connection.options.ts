import { readFileSync } from 'fs';
import { isIP } from 'net';

/**
 * Opciones compartidas de conexión segura MySQL 8.0 / MariaDB 12.x (mysql2).
 *
 * Política:
 * - TLS verificado (`rejectUnauthorized: true`, mínimo TLS 1.2) siempre que
 *   `DB_SSL=true`.
 * - Para hosts no locales (p. ej. `srv2082.hstgr.io`), TLS es **obligatorio**:
 *   omitir `DB_SSL` o fijarlo en `false` falla de forma cerrada.
 * - En entornos locales autorizados (`127.0.0.1`, `localhost`, `::1`, `mysql`,
 *   `odonto-lab-mysql`), `DB_SSL` es opcional.
 * - Pool conservador por defecto (máx. 5 conexiones) e `idleTimeout` de 10 s
 *   para evitar conexiones ociosas muertas frente a `wait_timeout = 20 s` de
 *   Hostinger Business.
 * - `mysql2` no reintenta escrituras automáticamente ante cortes de conexión.
 */

const LOCAL_HOSTS_ALLOWLIST = new Set([
  '127.0.0.1',
  'localhost',
  '::1',
  'mysql',
  'odonto-lab-mysql',
]);

export const DEFAULT_POOL_MAX = 5;
export const MAX_ALLOWED_POOL_SIZE = 50;
export const DEFAULT_POOL_IDLE_TIMEOUT_MS = 10_000;
export const DEFAULT_CONNECT_TIMEOUT_MS = 10_000;
export const DEFAULT_KEEP_ALIVE_DELAY_MS = 5_000;

export interface VerifiedTlsOptions {
  readonly rejectUnauthorized: true;
  readonly minVersion: 'TLSv1.2';
  readonly servername?: string;
  readonly ca?: string;
}

export interface MysqlPoolExtraOptions {
  readonly connectionLimit: number;
  readonly maxIdle: number;
  readonly idleTimeout: number;
  readonly connectTimeout: number;
  readonly waitForConnections: true;
  readonly queueLimit: 0;
  readonly enableKeepAlive: true;
  readonly keepAliveInitialDelay: number;
}

export function isLocalDatabaseHost(host: string | undefined): boolean {
  const normalized = (host ?? '').trim().toLowerCase();
  if (!normalized) {
    return true;
  }
  return LOCAL_HOSTS_ALLOWLIST.has(normalized);
}

function parseBooleanFlag(
  raw: string | undefined,
  varName: string,
): boolean | undefined {
  if (raw === undefined) {
    return undefined;
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized === '') {
    return undefined;
  }
  if (normalized === 'true' || normalized === '1') {
    return true;
  }
  if (normalized === 'false' || normalized === '0') {
    return false;
  }
  throw new Error(
    `Valor inválido para ${varName}: "${raw}". Use "true" o "false".`,
  );
}

function parsePositiveInt(
  raw: string | undefined,
  varName: string,
  defaultValue: number,
  min: number,
  max: number,
): number {
  if (raw === undefined || raw.trim() === '') {
    return defaultValue;
  }
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new Error(
      `Valor inválido para ${varName}: debe ser un entero entre ${min} y ${max}.`,
    );
  }
  const parsed = Number.parseInt(trimmed, 10);
  if (parsed < min || parsed > max) {
    throw new Error(
      `Valor fuera de rango para ${varName}: ${parsed} (rango permitido: ${min}..${max}).`,
    );
  }
  return parsed;
}

export function resolveMysqlSslOption(
  env: NodeJS.ProcessEnv = process.env,
): VerifiedTlsOptions | undefined {
  const host = (env.DB_HOST ?? '').trim();
  const sslFlag = parseBooleanFlag(env.DB_SSL, 'DB_SSL');
  const isLocal = isLocalDatabaseHost(host);

  if (sslFlag === false && !isLocal) {
    throw new Error(
      `Configuración insegura: DB_SSL=false no está permitido para host remoto "${host}".`,
    );
  }

  if (sslFlag === undefined && !isLocal) {
    throw new Error(
      `Configuración insegura: DB_SSL=true es obligatorio para host remoto "${host}".`,
    );
  }

  if (!sslFlag) {
    return undefined;
  }

  const caFile = env.DB_SSL_CA_FILE?.trim();
  const ca = caFile ? readFileSync(caFile, 'utf8') : undefined;
  const servername = host && isIP(host) === 0 ? host : undefined;

  return {
    rejectUnauthorized: true,
    minVersion: 'TLSv1.2',
    ...(servername ? { servername } : {}),
    ...(ca ? { ca } : {}),
  };
}

export function resolveMysqlPoolExtraOptions(
  env: NodeJS.ProcessEnv = process.env,
  defaultMax = DEFAULT_POOL_MAX,
): MysqlPoolExtraOptions {
  const connectionLimit = parsePositiveInt(
    env.DB_POOL_MAX,
    'DB_POOL_MAX',
    defaultMax,
    1,
    MAX_ALLOWED_POOL_SIZE,
  );
  const idleTimeout = parsePositiveInt(
    env.DB_POOL_IDLE_TIMEOUT_MS,
    'DB_POOL_IDLE_TIMEOUT_MS',
    DEFAULT_POOL_IDLE_TIMEOUT_MS,
    1_000,
    600_000,
  );
  const connectTimeout = parsePositiveInt(
    env.DB_CONNECT_TIMEOUT_MS,
    'DB_CONNECT_TIMEOUT_MS',
    DEFAULT_CONNECT_TIMEOUT_MS,
    1_000,
    60_000,
  );

  return {
    connectionLimit,
    maxIdle: Math.min(connectionLimit, DEFAULT_POOL_MAX),
    idleTimeout,
    connectTimeout,
    waitForConnections: true,
    queueLimit: 0,
    enableKeepAlive: true,
    keepAliveInitialDelay: DEFAULT_KEEP_ALIVE_DELAY_MS,
  };
}
