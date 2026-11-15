export const ALLOWED_LOCAL_HOST = '127.0.0.1' as const;
export const ALLOWED_LOCAL_PORT = 3306 as const;

export const ALLOWED_LOCAL_DATABASES = Object.freeze([
  'odontologia_api_dev',
  'odontologia_api_test',
] as const);

export type AllowedLocalDatabase = (typeof ALLOWED_LOCAL_DATABASES)[number];
export type LocalExecutionMode = 'dev' | 'test';

export interface LocalDatabaseTargetInput {
  readonly mode: LocalExecutionMode;
  readonly host: string;
  readonly port: number;
  readonly database: string;
  readonly username: string;
  readonly password: string;
}

export interface ValidatedLocalDatabaseTarget {
  readonly mode: LocalExecutionMode;
  readonly host: typeof ALLOWED_LOCAL_HOST;
  readonly port: typeof ALLOWED_LOCAL_PORT;
  readonly database: AllowedLocalDatabase;
  readonly username: string;
  readonly password: string;
}

const FORBIDDEN_CONNECTION_KEYS = [
  'url',
  'socketPath',
  'replication',
] as const;

const FORBIDDEN_IDENTIFIER_PATTERN = /(?:^|[_-])(iva|fiscal|timbrado|factura)(?:$|[_-])/i;

export function sanitizeErrorMessage(
  message: string,
  secretsToRedact: readonly string[] = [],
): string {
  let sanitized = message.replace(
    /(password|passwd|pwd|secret)\s*[:=]\s*(['"]?)[^\s,'";]+(\2)/gi,
    '$1=[REDACTED]',
  );

  for (const secret of secretsToRedact) {
    if (typeof secret === 'string' && secret.length > 0) {
      sanitized = sanitized.split(secret).join('[REDACTED]');
    }
  }

  return sanitized;
}

export function createSanitizedError(
  message: string,
  secretsToRedact: readonly string[] = [],
): Error {
  return new Error(sanitizeErrorMessage(message, secretsToRedact));
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function assertLocalDatabaseTarget(
  rawInput: unknown,
): ValidatedLocalDatabaseTarget {
  if (!isPlainRecord(rawInput)) {
    throw new Error(
      'Configuración de destino local inválida: se requiere un objeto explícito.',
    );
  }

  const candidatePassword =
    typeof rawInput.password === 'string' ? [rawInput.password] : [];

  for (const forbiddenKey of FORBIDDEN_CONNECTION_KEYS) {
    if (
      Object.prototype.hasOwnProperty.call(rawInput, forbiddenKey) &&
      rawInput[forbiddenKey] !== undefined
    ) {
      throw createSanitizedError(
        `Propiedad de conexión no permitida en baseline local: "${forbiddenKey}".`,
        candidatePassword,
      );
    }
  }

  const { mode, host, port, database, username, password } = rawInput;

  if (mode !== 'dev' && mode !== 'test') {
    throw createSanitizedError(
      'Modo de ejecución inválido: debe ser explícitamente "dev" o "test".',
      candidatePassword,
    );
  }

  if (
    typeof host !== 'string' ||
    host.trim() !== host ||
    host !== ALLOWED_LOCAL_HOST
  ) {
    throw createSanitizedError(
      `Host no permitido para baseline local. Solo se admite "${ALLOWED_LOCAL_HOST}".`,
      candidatePassword,
    );
  }

  if (
    typeof port !== 'number' ||
    !Number.isInteger(port) ||
    port !== ALLOWED_LOCAL_PORT
  ) {
    throw createSanitizedError(
      `Puerto no permitido para baseline local. Solo se admite ${ALLOWED_LOCAL_PORT}.`,
      candidatePassword,
    );
  }

  if (typeof database !== 'string' || database.trim() !== database || database.length === 0) {
    throw createSanitizedError(
      'Nombre de base de datos inválido o faltante.',
      candidatePassword,
    );
  }

  if (FORBIDDEN_IDENTIFIER_PATTERN.test(database)) {
    throw createSanitizedError(
      'Base de datos rechazada: referencias a dominios externos/IVA están prohibidas.',
      candidatePassword,
    );
  }

  if (
    !ALLOWED_LOCAL_DATABASES.includes(database as AllowedLocalDatabase)
  ) {
    throw createSanitizedError(
      `Base de datos no autorizada en allowlist local: "${database}".`,
      candidatePassword,
    );
  }

  if (mode === 'test' && database !== 'odontologia_api_test') {
    throw createSanitizedError(
      'En modo "test" únicamente se permite la base de datos "odontologia_api_test".',
      candidatePassword,
    );
  }

  if (
    typeof username !== 'string' ||
    username.trim() !== username ||
    username.length === 0
  ) {
    throw createSanitizedError(
      'Usuario de base de datos inválido o faltante.',
      candidatePassword,
    );
  }

  if (typeof password !== 'string' || password.length === 0) {
    throw new Error(
      'Credencial de base de datos faltante o inválida.',
    );
  }

  return Object.freeze({
    mode,
    host: ALLOWED_LOCAL_HOST,
    port: ALLOWED_LOCAL_PORT,
    database: database as AllowedLocalDatabase,
    username,
    password,
  });
}
