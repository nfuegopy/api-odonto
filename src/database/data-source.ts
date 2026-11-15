import type { DataSource } from 'typeorm';
import type { MysqlConnectionOptions } from 'typeorm/driver/mysql/MysqlConnectionOptions';
import {
  assertLocalDatabaseTarget,
  createSanitizedError,
  type LocalDatabaseTargetInput,
  sanitizeErrorMessage,
} from './assert-local-target';

export type ExplicitClassReference = abstract new (...args: never[]) => unknown;

export const FORCED_MYSQL_OPTIONS = Object.freeze({
  type: 'mysql' as const,
  synchronize: false as const,
  migrationsRun: false as const,
  dropSchema: false as const,
  charset: 'utf8mb4' as const,
  timezone: 'Z' as const,
  multipleStatements: false as const,
  legacySpatialSupport: false as const,
});

export const SET_UTC_SESSION_SQL = "SET SESSION time_zone = '+00:00'" as const;
export const SELECT_UTC_SESSION_SQL =
  'SELECT @@session.time_zone AS time_zone' as const;
export const EXPECTED_UTC_TIME_ZONE = '+00:00' as const;

/**
 * Validación auxiliar de planificación únicamente.
 * No autoriza ni desbloquea la creación de una instancia DataSource ejecutable
 * mientras el registro cerrado y revisado de la baseline permanezca pendiente.
 */
export interface LocalDataSourceConfigInput extends LocalDatabaseTargetInput {
  readonly entities: readonly ExplicitClassReference[];
  readonly migrations: readonly ExplicitClassReference[];
  readonly requiredEntityNames?: readonly string[];
  readonly requiredMigrationNames?: readonly string[];
}

export interface InjectedQueryRunnerLike {
  readonly isReleased?: boolean;
  query(query: string, parameters?: unknown[]): Promise<unknown>;
}

export interface UtcGuardedQueryRunner {
  readonly isUtcVerified: boolean;
  ensureUtcSession(): Promise<void>;
  executeBusinessQuery<T = unknown>(
    sql: string,
    parameters?: unknown[],
  ): Promise<T>;
}

const FORBIDDEN_CLASS_NAME_PATTERN =
  /^(AppModule)$|(?:iva|fiscal|timbrado|factura|sifen)/i;

export function validateExplicitClassList(
  items: unknown,
  kind: 'entities' | 'migrations',
  requiredNames: readonly string[] = [],
  secretsToRedact: readonly string[] = [],
): readonly ExplicitClassReference[] {
  if (!Array.isArray(items)) {
    throw createSanitizedError(
      `La lista de ${kind} debe ser un arreglo explícito de clases (sin globs ni autoload).`,
      secretsToRedact,
    );
  }

  if (items.length === 0) {
    throw createSanitizedError(
      `La lista explícita de ${kind} está vacía o incompleta; no se habilita ejecución.`,
      secretsToRedact,
    );
  }

  if (!Array.isArray(requiredNames)) {
    throw createSanitizedError(
      `La lista auxiliar requiredNames para ${kind} debe ser un arreglo explícito.`,
      secretsToRedact,
    );
  }

  const seen = new Set<ExplicitClassReference>();
  const names = new Set<string>();

  for (const item of items) {
    if (typeof item !== 'function') {
      throw createSanitizedError(
        `Elemento inválido en ${kind}: se prohíben globs, rutas string u objetos; use referencias de clase explícitas.`,
        secretsToRedact,
      );
    }

    const className = item.name?.trim() ?? '';
    if (className.length === 0) {
      throw createSanitizedError(
        `Elemento inválido en ${kind}: toda clase debe tener un identificador explícito.`,
        secretsToRedact,
      );
    }

    if (FORBIDDEN_CLASS_NAME_PATTERN.test(className)) {
      throw createSanitizedError(
        `Clase no permitida en ${kind} ("${className}"): prohibido importar AppModule o módulos fiscales/IVA.`,
        secretsToRedact,
      );
    }

    if (seen.has(item as ExplicitClassReference)) {
      throw createSanitizedError(
        `Referencia de clase duplicada en lista explícita de ${kind}: "${className}".`,
        secretsToRedact,
      );
    }

    if (names.has(className)) {
      throw createSanitizedError(
        `Nombre de clase duplicado en lista explícita de ${kind}: "${className}".`,
        secretsToRedact,
      );
    }

    seen.add(item as ExplicitClassReference);
    names.add(className);
  }

  const seenRequired = new Set<string>();
  for (const requiredName of requiredNames) {
    if (typeof requiredName !== 'string' || requiredName.trim() !== requiredName || requiredName.length === 0) {
      throw createSanitizedError(
        `Nombre requerido inválido en validación auxiliar de ${kind}.`,
        secretsToRedact,
      );
    }

    if (seenRequired.has(requiredName)) {
      throw createSanitizedError(
        `Nombre requerido duplicado en validación auxiliar de ${kind}: "${requiredName}".`,
        secretsToRedact,
      );
    }
    seenRequired.add(requiredName);

    if (!names.has(requiredName)) {
      throw createSanitizedError(
        `Manifiesto de ${kind} incompleto: falta la clase requerida "${requiredName}". No se habilita ejecución.`,
        secretsToRedact,
      );
    }
  }

  return Object.freeze([...seen]);
}

export function buildLocalDataSourceOptions(
  rawInput: LocalDataSourceConfigInput,
): Readonly<MysqlConnectionOptions> {
  const target = assertLocalDatabaseTarget(rawInput);
  const secrets = [target.password];

  const entities = validateExplicitClassList(
    rawInput.entities,
    'entities',
    rawInput.requiredEntityNames ?? [],
    secrets,
  );

  const migrations = validateExplicitClassList(
    rawInput.migrations,
    'migrations',
    rawInput.requiredMigrationNames ?? [],
    secrets,
  );

  const frozenEntities = Object.freeze([...entities]);
  const frozenMigrations = Object.freeze([...migrations]);
  const frozenSubscribers = Object.freeze([] as never[]);

  const options: MysqlConnectionOptions = {
    type: FORCED_MYSQL_OPTIONS.type,
    host: target.host,
    port: target.port,
    database: target.database,
    username: target.username,
    password: target.password,
    charset: FORCED_MYSQL_OPTIONS.charset,
    timezone: FORCED_MYSQL_OPTIONS.timezone,
    synchronize: FORCED_MYSQL_OPTIONS.synchronize,
    migrationsRun: FORCED_MYSQL_OPTIONS.migrationsRun,
    dropSchema: FORCED_MYSQL_OPTIONS.dropSchema,
    multipleStatements: FORCED_MYSQL_OPTIONS.multipleStatements,
    legacySpatialSupport: FORCED_MYSQL_OPTIONS.legacySpatialSupport,
    entities: frozenEntities as unknown as MysqlConnectionOptions['entities'],
    migrations:
      frozenMigrations as unknown as MysqlConnectionOptions['migrations'],
    subscribers:
      frozenSubscribers as unknown as MysqlConnectionOptions['subscribers'],
  };

  return Object.freeze(options);
}

/**
 * Permanece cerrado por defecto (fail-closed) hasta que un microticket posterior
 * integre el registro cerrado y revisado de entidades y migraciones reales.
 * Ningún flag booleano, requiredNames ni clase suministrada por caller desbloquea
 * la instanciación de DataSource en G01.
 */
export function createLocalDataSource(
  rawInput: LocalDataSourceConfigInput,
): DataSource {
  const options = buildLocalDataSourceOptions(rawInput);
  const secrets =
    typeof options.password === 'string' ? [options.password] : [];

  throw createSanitizedError(
    'Creación de DataSource bloqueada (fail-closed): el registro cerrado y revisado de entidades/migraciones de la baseline aún no está integrado en G01.',
    secrets,
  );
}

export function redactDataSourceOptions(
  options: MysqlConnectionOptions,
): Readonly<Record<string, unknown>> {
  return Object.freeze({
    ...options,
    password: '[REDACTED]',
  });
}

function extractVerifiedTimeZone(result: unknown): string | null {
  if (!Array.isArray(result) || result.length !== 1) {
    return null;
  }

  const row = result[0];
  if (typeof row !== 'object' || row === null) {
    return null;
  }

  const record = row as Record<string, unknown>;
  const candidate =
    record.time_zone ??
    record.sessionTimeZone ??
    record['@@session.time_zone'];

  return typeof candidate === 'string' ? candidate : null;
}

export async function ensureQueryRunnerUtcSession(
  queryRunner: InjectedQueryRunnerLike,
  secretsToRedact: readonly string[] = [],
): Promise<void> {
  if (
    typeof queryRunner !== 'object' ||
    queryRunner === null ||
    typeof queryRunner.query !== 'function'
  ) {
    throw createSanitizedError(
      'QueryRunner inválido: se requiere una instancia inyectada con método query().',
      secretsToRedact,
    );
  }

  if (queryRunner.isReleased === true) {
    throw createSanitizedError(
      'No se puede configurar sesión UTC sobre un QueryRunner ya liberado.',
      secretsToRedact,
    );
  }

  try {
    await queryRunner.query(SET_UTC_SESSION_SQL);
  } catch (error) {
    const rawMsg =
      error instanceof Error ? error.message : 'Error desconocido en SET SESSION';
    throw createSanitizedError(
      `Fallo al fijar sesión UTC en QueryRunner: ${rawMsg}`,
      secretsToRedact,
    );
  }

  let verificationRows: unknown;
  try {
    verificationRows = await queryRunner.query(SELECT_UTC_SESSION_SQL);
  } catch (error) {
    const rawMsg =
      error instanceof Error
        ? error.message
        : 'Error desconocido al verificar time_zone';
    throw createSanitizedError(
      `Fallo al verificar sesión UTC en QueryRunner: ${rawMsg}`,
      secretsToRedact,
    );
  }

  const actualTimeZone = extractVerifiedTimeZone(verificationRows);
  if (actualTimeZone !== EXPECTED_UTC_TIME_ZONE) {
    throw createSanitizedError(
      `Verificación UTC fallida en QueryRunner: se esperaba "${EXPECTED_UTC_TIME_ZONE}" y se obtuvo "${String(actualTimeZone)}".`,
      secretsToRedact,
    );
  }
}

export function createUtcGuardedQueryRunner(
  queryRunner: InjectedQueryRunnerLike,
  secretsToRedact: readonly string[] = [],
): UtcGuardedQueryRunner {
  let verified = false;

  return {
    get isUtcVerified(): boolean {
      return verified;
    },

    async ensureUtcSession(): Promise<void> {
      verified = false;
      await ensureQueryRunnerUtcSession(queryRunner, secretsToRedact);
      verified = true;
    },

    async executeBusinessQuery<T = unknown>(
      sql: string,
      parameters?: unknown[],
    ): Promise<T> {
      if (!verified) {
        throw createSanitizedError(
          'Ejecución bloqueada: debe fijar y verificar SET SESSION time_zone="+00:00" antes de ejecutar SQL de negocio.',
          secretsToRedact,
        );
      }

      if (queryRunner.isReleased === true) {
        verified = false;
        throw createSanitizedError(
          'Ejecución bloqueada: el QueryRunner fue liberado.',
          secretsToRedact,
        );
      }

      try {
        return (await queryRunner.query(sql, parameters)) as T;
      } catch (error) {
        const rawMsg =
          error instanceof Error
            ? error.message
            : 'Error en ejecución de SQL de negocio';
        throw new Error(sanitizeErrorMessage(rawMsg, secretsToRedact));
      }
    },
  };
}

export async function withVerifiedUtcQueryRunner<T>(
  queryRunner: InjectedQueryRunnerLike,
  work: (guardedRunner: UtcGuardedQueryRunner) => Promise<T>,
  secretsToRedact: readonly string[] = [],
): Promise<T> {
  const guardedRunner = createUtcGuardedQueryRunner(
    queryRunner,
    secretsToRedact,
  );
  await guardedRunner.ensureUtcSession();
  return work(guardedRunner);
}
