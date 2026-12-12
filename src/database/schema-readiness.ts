import type { DataSource } from 'typeorm';
import { EXPECTED_BASELINE_MIGRATIONS } from './baseline.registry';

export interface SchemaReadinessResult {
  readonly ok: boolean;
  readonly database: string | null;
  readonly appliedCount: number;
  readonly expectedCount: number;
  readonly missingMigrations: readonly string[];
  readonly message: string;
}

export type SchemaCheckMode = 'strict' | 'warn' | 'skip';

export function resolveSchemaCheckMode(
  env: NodeJS.ProcessEnv = process.env,
): SchemaCheckMode {
  const raw = env.SCHEMA_CHECK_MODE?.trim().toLowerCase();
  if (raw === 'strict' || raw === 'warn' || raw === 'skip') {
    return raw;
  }
  return env.NODE_ENV === 'production' ? 'strict' : 'warn';
}

/**
 * D-02 — Verifica de forma explícita y de solo lectura que la tabla `migrations`
 * contenga todas las migraciones del registro `EXPECTED_BASELINE_MIGRATIONS`.
 * Nunca expone credenciales, host ni contraseñas en el mensaje.
 */
export async function verifySchemaReadiness(
  ds: Pick<DataSource, 'query'>,
  expectedNames: readonly string[] = EXPECTED_BASELINE_MIGRATIONS.map(
    (m) => m.className,
  ),
): Promise<SchemaReadinessResult> {
  const expectedCount = expectedNames.length;
  let database: string | null = null;
  try {
    const dbRows = (await ds.query('SELECT DATABASE() AS db')) as Array<{
      db?: string | null;
    }>;
    database = dbRows[0]?.db ?? null;
  } catch {
    return {
      ok: false,
      database: null,
      appliedCount: 0,
      expectedCount,
      missingMigrations: expectedNames,
      message:
        'No se pudo consultar la base destino para verificar el esquema. Revisá la conectividad y las variables de entorno.',
    };
  }

  let appliedSet: Set<string>;
  try {
    const rows = (await ds.query('SELECT `name` FROM `migrations`')) as Array<{
      name?: string;
    }>;
    appliedSet = new Set(
      rows
        .map((r) => (typeof r.name === 'string' ? r.name : ''))
        .filter((n) => n.length > 0),
    );
  } catch {
    return {
      ok: false,
      database,
      appliedCount: 0,
      expectedCount,
      missingMigrations: expectedNames,
      message: `La tabla migrations no existe en "${database ?? 'desconocida'}". Ejecutá el procedimiento explícito de migración antes de iniciar la API.`,
    };
  }

  const missingMigrations = expectedNames.filter((n) => !appliedSet.has(n));
  const appliedCount = expectedCount - missingMigrations.length;

  if (missingMigrations.length > 0) {
    return {
      ok: false,
      database,
      appliedCount,
      expectedCount,
      missingMigrations,
      message:
        `Esquema desactualizado en "${database ?? 'desconocida'}" (${appliedCount}/${expectedCount}). ` +
        `Faltan migraciones: ${missingMigrations.join(', ')}. ` +
        'Ejecutá el procedimiento explícito de migración (con respaldo previo) antes de iniciar la API.',
    };
  }

  return {
    ok: true,
    database,
    appliedCount,
    expectedCount,
    missingMigrations: [],
    message: `Esquema compatible en "${database ?? 'desconocida'}" (${appliedCount}/${expectedCount} migraciones aplicadas).`,
  };
}
