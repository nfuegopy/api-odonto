/**
 * Runner CLI idempotente para catálogos clínicos iniciales:
 * - dental_finding_types (13 hallazgos)
 * - procedure_catalog (12 procedimientos con precio sugerido en PYG)
 *
 * No pisa cambios existentes (INSERT ... WHERE NOT EXISTS), no borra filas,
 * exige TLS verificado y sesión UTC para hosts remotos (MariaDB Hostinger).
 *
 * Uso (desde sistema-odontologico/api, tras `npm run build`):
 *   npm run db:seed-clinical -- --dry-run
 *   SEED_DB_HOST=... SEED_DB_SSL=true SEED_DB_USER=... SEED_DB_PASSWORD=... \
 *     npm run db:seed-clinical -- --apply --database=<base> --confirm=<base>
 */
import {
  DENTAL_FINDING_TYPES_SEED,
  PROCEDURE_CATALOG_SEED,
} from '../../clinica/clinical-catalogs';
import {
  connectionConfigFromEnv,
  parseSeedArgs,
  typeormConnector,
  type SeedConnector,
  type SeedExecutor,
} from './run-seeds';

export const CLINICAL_CATALOG_TABLES = [
  'dental_finding_types',
  'procedure_catalog',
] as const;

export const CLINICAL_REQUIRED_MIGRATIONS = [
  'Odontogram1800000000013',
  'Treatments1800000000014',
] as const;

export interface ClinicalSeedReport {
  mode: 'dry-run' | 'apply';
  database?: string;
  plannedFindings: number;
  plannedProcedures: number;
  insertedFindings: number;
  existingFindings: number;
  insertedProcedures: number;
  existingProcedures: number;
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

export async function preflightClinical(
  db: SeedExecutor,
  database: string,
): Promise<void> {
  await db.query("SET time_zone = '+00:00'");
  const ctx = firstRow(
    await db.query('SELECT DATABASE() AS db, @@session.time_zone AS tz'),
  );
  if (!ctx || ctx.db !== database) {
    throw new Error(
      `Base conectada (${String(ctx?.db)}) distinta de la confirmada (${database}).`,
    );
  }
  if (ctx.tz !== '+00:00') {
    throw new Error('La sesión no quedó en UTC.');
  }
  const tables = readCount(
    await db.query(
      'SELECT COUNT(*) AS total FROM information_schema.tables ' +
        `WHERE table_schema = DATABASE() AND table_name IN (${placeholders(CLINICAL_CATALOG_TABLES.length)})`,
      CLINICAL_CATALOG_TABLES,
    ),
  );
  if (tables !== CLINICAL_CATALOG_TABLES.length) {
    throw new Error('Faltan tablas de catálogos clínicos (migraciones 13/14).');
  }
  const migrations = readCount(
    await db.query(
      `SELECT COUNT(*) AS total FROM migrations WHERE name IN (${placeholders(CLINICAL_REQUIRED_MIGRATIONS.length)})`,
      CLINICAL_REQUIRED_MIGRATIONS,
    ),
  );
  if (migrations !== CLINICAL_REQUIRED_MIGRATIONS.length) {
    throw new Error('Las migraciones 13 y 14 no están registradas.');
  }
}

export async function verifyClinicalCatalogs(db: SeedExecutor): Promise<void> {
  const findingCodes = DENTAL_FINDING_TYPES_SEED.map((f) => f.code);
  const fCount = readCount(
    await db.query(
      `SELECT COUNT(*) AS total FROM \`dental_finding_types\` WHERE \`code\` IN (${placeholders(findingCodes.length)})`,
      findingCodes,
    ),
  );
  if (fCount !== findingCodes.length) {
    throw new Error(
      `Verificación fallida en dental_finding_types: ${String(fCount)}/${findingCodes.length}.`,
    );
  }

  const procCodes = PROCEDURE_CATALOG_SEED.map((p) => p.code);
  const pCount = readCount(
    await db.query(
      `SELECT COUNT(*) AS total FROM \`procedure_catalog\` WHERE \`code\` IN (${placeholders(procCodes.length)})`,
      procCodes,
    ),
  );
  if (pCount !== procCodes.length) {
    throw new Error(
      `Verificación fallida en procedure_catalog: ${String(pCount)}/${procCodes.length}.`,
    );
  }
}

export async function applyClinicalSeeds(db: SeedExecutor): Promise<{
  insertedFindings: number;
  existingFindings: number;
  insertedProcedures: number;
  existingProcedures: number;
}> {
  let insertedFindings = 0;
  let existingFindings = 0;
  let insertedProcedures = 0;
  let existingProcedures = 0;

  await db.query('START TRANSACTION');
  try {
    for (const [i, f] of DENTAL_FINDING_TYPES_SEED.entries()) {
      const r = await db.query(
        'INSERT INTO `dental_finding_types` (`code`, `name`, `applies_to`, `category`, `color`, `is_absence`, `active`, `sort_order`) ' +
          'SELECT ?, ?, ?, ?, ?, ?, 1, ? FROM DUAL ' +
          'WHERE NOT EXISTS (SELECT 1 FROM `dental_finding_types` WHERE `code` = ?)',
        [
          f.code,
          f.name,
          f.applies_to,
          f.category,
          f.color,
          f.is_absence ? 1 : 0,
          (i + 1) * 10,
          f.code,
        ],
      );
      const rows = affectedRows(r);
      if (rows === 1) insertedFindings++;
      else if (rows === 0) existingFindings++;
      else
        throw new Error(
          `Resultado inesperado en dental_finding_types:${f.code} (${String(rows)}).`,
        );
    }

    for (const [i, p] of PROCEDURE_CATALOG_SEED.entries()) {
      const r = await db.query(
        'INSERT INTO `procedure_catalog` (`code`, `name`, `requires`, `default_price`, `result_finding_type_id`, `active`, `sort_order`) ' +
          'SELECT ?, ?, ?, ?, (SELECT `id` FROM `dental_finding_types` WHERE `code` = ?), 1, ? FROM DUAL ' +
          'WHERE NOT EXISTS (SELECT 1 FROM `procedure_catalog` WHERE `code` = ?)',
        [
          p.code,
          p.name,
          p.requires,
          p.default_price,
          p.result ?? null,
          (i + 1) * 10,
          p.code,
        ],
      );
      const rows = affectedRows(r);
      if (rows === 1) insertedProcedures++;
      else if (rows === 0) existingProcedures++;
      else
        throw new Error(
          `Resultado inesperado en procedure_catalog:${p.code} (${String(rows)}).`,
        );
    }

    await verifyClinicalCatalogs(db);
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  }

  return {
    insertedFindings,
    existingFindings,
    insertedProcedures,
    existingProcedures,
  };
}

export async function runClinicalSeeds(
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  connector: SeedConnector = typeormConnector,
  log: (line: string) => void = console.log,
): Promise<ClinicalSeedReport> {
  const options = parseSeedArgs(argv);
  if (options.mode === 'dry-run') {
    log(
      `dry-run: ${DENTAL_FINDING_TYPES_SEED.length} hallazgos, ${PROCEDURE_CATALOG_SEED.length} procedimientos (sin conexión a MySQL).`,
    );
    return {
      mode: 'dry-run',
      plannedFindings: DENTAL_FINDING_TYPES_SEED.length,
      plannedProcedures: PROCEDURE_CATALOG_SEED.length,
      insertedFindings: 0,
      existingFindings: 0,
      insertedProcedures: 0,
      existingProcedures: 0,
    };
  }

  const database = options.database!;
  const conn = await connector(connectionConfigFromEnv(env, database));
  try {
    await preflightClinical(conn, database);
    const stats = await applyClinicalSeeds(conn);
    log(
      `apply en ${database}: hallazgos +${stats.insertedFindings} (existentes ${stats.existingFindings}), ` +
        `procedimientos +${stats.insertedProcedures} (existentes ${stats.existingProcedures}).`,
    );
    return {
      mode: 'apply',
      database,
      plannedFindings: DENTAL_FINDING_TYPES_SEED.length,
      plannedProcedures: PROCEDURE_CATALOG_SEED.length,
      ...stats,
    };
  } finally {
    await conn.close();
  }
}

if (require.main === module) {
  runClinicalSeeds(process.argv.slice(2), process.env).catch((error: Error) => {
    console.error(`Seeds clínicos abortados: ${error.message}`);
    process.exit(1);
  });
}
