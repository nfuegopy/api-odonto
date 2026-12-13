/**
 * Runner CLI idempotente para datos maestros geográficos (Paraguay / INE CNPV 2022)
 * y `tipos_documento`.
 *
 * - Compatible con MariaDB Hostinger (TLS verificado fail-closed + sesión UTC + pool=1).
 * - Por defecto `--dry-run` (no conecta a la base).
 * - `--apply --database=<base> --confirm=<base>`: exige confirmar la base dos veces.
 * - `--with-districts=<ruta.csv|.json>`: importa distritos oficiales adicionales del INE
 *   validando códigos `00`..`17`, duplicados y homónimos.
 * - Nunca ejecuta UPDATE, DELETE, REPLACE, TRUNCATE ni DROP: no sobrescribe ediciones manuales.
 *
 * Uso (tras `npm run build`):
 *   npm run db:seed-geo -- --dry-run
 *   npm run db:seed-geo -- --dry-run --with-districts=/ruta/distritos_ine_2022.csv
 *   SEED_DB_HOST=... SEED_DB_SSL=true SEED_DB_USER=... SEED_DB_PASSWORD=... \
 *     npm run db:seed-geo -- --apply --database=<base> --confirm=<base>
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  connectionConfigFromEnv,
  typeormConnector,
  type SeedConnector,
  type SeedExecutor,
} from './run-seeds';

export interface PaisSeed {
  nombre: string;
  codigo_aplicacion: string;
  codigo_oficial: string;
}

export interface DepartamentoSeed {
  pais_codigo_aplicacion: string;
  codigo_aplicacion: string;
  codigo_oficial: string;
  nombre: string;
  tipo: 'department' | 'capital';
}

export interface CiudadSeed {
  departamento_codigo_oficial: string;
  codigo_aplicacion: string;
  codigo_oficial: string;
  nombre: string;
}

export interface TipoDocumentoSeed {
  codigo: string;
  nombre: string;
}

export interface GeoDataset {
  paises: PaisSeed[];
  departamentos: DepartamentoSeed[];
  ciudades: CiudadSeed[];
  tiposDocumento: TipoDocumentoSeed[];
}

export interface GeoTableStats {
  expected: number;
  inserted: number;
  existing: number;
  skipped: number;
  conflicts: string[];
}

export interface GeoSeedReport {
  mode: 'dry-run' | 'apply';
  database?: string;
  paises: GeoTableStats;
  departamentos: GeoTableStats;
  ciudades: GeoTableStats;
  tipos_documento: GeoTableStats;
  homonyms: Array<{ nombre: string; departamentos: string[] }>;
}

export interface GeoRunOptions {
  mode: 'dry-run' | 'apply';
  database?: string;
  districtsFile?: string;
}

const DB_NAME_PATTERN = /^[A-Za-z0-9_]+$/;
const VALID_DEPT_CODES = new Set(
  Array.from({ length: 18 }, (_, i) => String(i).padStart(2, '0')),
);

export const GEO_REQUIRED_TABLES = [
  'paises',
  'departamentos',
  'ciudades',
  'tipos_documento',
] as const;

export function parseGeoArgs(argv: readonly string[]): GeoRunOptions {
  const allowed = /^--(dry-run|apply|database=.+|confirm=.+|with-districts=.+)$/;
  for (const arg of argv) {
    if (!allowed.test(arg)) {
      throw new Error(`Argumento no reconocido: ${arg}`);
    }
  }
  const value = (name: string) =>
    argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);

  const districtsFile = value('with-districts');
  const apply = argv.includes('--apply');
  if (apply && argv.includes('--dry-run')) {
    throw new Error('Use --dry-run o --apply, no ambos.');
  }
  if (!apply) {
    return { mode: 'dry-run', districtsFile };
  }
  const database = value('database');
  const confirm = value('confirm');
  if (!database || !confirm) {
    throw new Error('--apply exige --database=<base> y --confirm=<base>.');
  }
  if (database !== confirm) {
    throw new Error('--database y --confirm no coinciden.');
  }
  if (!DB_NAME_PATTERN.test(database)) {
    throw new Error(`Nombre de base no permitido: ${database}`);
  }
  return { mode: 'apply', database, districtsFile };
}

export function slugifyGeo(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Parsea un archivo oficial INE de distritos (JSON o CSV con columnas
 * departamento_codigo, distrito_codigo, nombre — admite ';' o ',').
 */
export function parseDistrictsFile(filePath: string): CiudadSeed[] {
  const raw = readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
  const trimmed = raw.trim();
  if (!trimmed) throw new Error('Archivo de distritos vacío.');

  let items: Array<{
    departamento_codigo_oficial: string;
    codigo_oficial: string;
    nombre: string;
  }> = [];

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed) as unknown;
    const rows = Array.isArray(parsed)
      ? parsed
      : (parsed as { ciudades?: unknown; distritos?: unknown }).ciudades ??
        (parsed as { distritos?: unknown }).distritos;
    if (!Array.isArray(rows)) {
      throw new Error('JSON de distritos inválido: se esperaba un arreglo.');
    }
    items = rows.map((r) => {
      const obj = r as Record<string, unknown>;
      const dept = String(
        obj.departamento_codigo_oficial ??
          obj.dpto ??
          obj.codigo_departamento ??
          '',
      )
        .trim()
        .padStart(2, '0');
      const code = String(
        obj.codigo_oficial ?? obj.distrito ?? obj.codigo_distrito ?? '',
      ).trim();
      const name = String(obj.nombre ?? obj.distrito_desc ?? '').trim();
      return {
        departamento_codigo_oficial: dept,
        codigo_oficial: code.length === 2 ? `${dept}${code}` : code.padStart(4, '0'),
        nombre: name,
      };
    });
  } else {
    const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) {
      throw new Error('CSV de distritos sin filas de datos.');
    }
    const sep = lines[0].includes(';') ? ';' : ',';
    const headers = lines[0].split(sep).map((h) => h.trim().toLowerCase());
    const idxDept = headers.findIndex((h) =>
      ['dpto', 'departamento_codigo', 'departamento_codigo_oficial', 'cod_dpto'].includes(h),
    );
    const idxDist = headers.findIndex((h) =>
      ['distrito', 'codigo_oficial', 'distrito_codigo', 'cod_dist'].includes(h),
    );
    const idxName = headers.findIndex((h) =>
      ['nombre', 'distrito_desc', 'nom_dist', 'desc_dist'].includes(h),
    );
    if (idxDept < 0 || idxDist < 0 || idxName < 0) {
      throw new Error(
        'Cabecera CSV inválida. Se requieren columnas de departamento, distrito y nombre.',
      );
    }
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(sep).map((c) => c.trim().replace(/^"|"$/g, ''));
      const dept = (cols[idxDept] ?? '').padStart(2, '0');
      const distRaw = cols[idxDist] ?? '';
      const name = cols[idxName] ?? '';
      items.push({
        departamento_codigo_oficial: dept,
        codigo_oficial:
          distRaw.length === 2 ? `${dept}${distRaw}` : distRaw.padStart(4, '0'),
        nombre: name,
      });
    }
  }

  return items.map((item) => ({
    departamento_codigo_oficial: item.departamento_codigo_oficial,
    codigo_oficial: item.codigo_oficial,
    codigo_aplicacion: `py-${item.departamento_codigo_oficial}-${slugifyGeo(item.nombre)}`,
    nombre: item.nombre,
  }));
}

export function loadDefaultGeoDataset(districtsFile?: string): GeoDataset {
  const dataDir = join(__dirname, 'data');
  const geoRaw = JSON.parse(
    readFileSync(join(dataDir, 'paraguay-geo.json'), 'utf8'),
  ) as {
    paises: PaisSeed[];
    departamentos: DepartamentoSeed[];
    ciudades: CiudadSeed[];
  };
  const docsRaw = JSON.parse(
    readFileSync(join(dataDir, 'tipos-documento.json'), 'utf8'),
  ) as {
    tipos_documento: TipoDocumentoSeed[];
  };

  let ciudades = [...geoRaw.ciudades];
  if (districtsFile) {
    const imported = parseDistrictsFile(districtsFile);
    const byCode = new Map<string, CiudadSeed>();
    for (const c of ciudades) byCode.set(c.codigo_oficial, c);
    for (const c of imported) byCode.set(c.codigo_oficial, c);
    ciudades = Array.from(byCode.values()).sort((a, b) =>
      a.codigo_oficial.localeCompare(b.codigo_oficial),
    );
  }

  return {
    paises: geoRaw.paises,
    departamentos: geoRaw.departamentos,
    ciudades,
    tiposDocumento: docsRaw.tipos_documento,
  };
}

export function validateGeoDataset(dataset: GeoDataset): {
  errors: string[];
  homonyms: Array<{ nombre: string; departamentos: string[] }>;
} {
  const errors: string[] = [];

  if (!dataset.paises.some((p) => p.codigo_aplicacion === 'py')) {
    errors.push('Falta Paraguay (codigo_aplicacion="py") en paises.');
  }

  const deptCodes = new Set<string>();
  const deptSlugs = new Set<string>();
  for (const d of dataset.departamentos) {
    if (!VALID_DEPT_CODES.has(d.codigo_oficial)) {
      errors.push(`Código de departamento inválido: ${d.codigo_oficial}`);
    }
    if (deptCodes.has(d.codigo_oficial)) {
      errors.push(`Código de departamento duplicado: ${d.codigo_oficial}`);
    }
    deptCodes.add(d.codigo_oficial);
    if (deptSlugs.has(d.codigo_aplicacion)) {
      errors.push(`Slug de departamento duplicado: ${d.codigo_aplicacion}`);
    }
    deptSlugs.add(d.codigo_aplicacion);
  }
  const asuncionDept = dataset.departamentos.find(
    (d) => d.codigo_oficial === '00',
  );
  if (!asuncionDept || asuncionDept.tipo !== 'capital') {
    errors.push(
      'Asunción (00) debe existir en departamentos con tipo="capital".',
    );
  }

  const cityCodes = new Set<string>();
  const citySlugByDept = new Set<string>();
  const namesToDepts = new Map<string, Set<string>>();
  for (const c of dataset.ciudades) {
    if (!deptCodes.has(c.departamento_codigo_oficial)) {
      errors.push(
        `Ciudad ${c.nombre} referencia departamento inexistente: ${c.departamento_codigo_oficial}`,
      );
    }
    if (cityCodes.has(c.codigo_oficial)) {
      errors.push(`Código oficial de ciudad duplicado: ${c.codigo_oficial}`);
    }
    cityCodes.add(c.codigo_oficial);
    const key = `${c.departamento_codigo_oficial}|${c.codigo_aplicacion}`;
    if (citySlugByDept.has(key)) {
      errors.push(`Slug de ciudad duplicado en departamento: ${key}`);
    }
    citySlugByDept.add(key);
    if (!c.nombre.trim()) {
      errors.push(`Ciudad sin nombre para código ${c.codigo_oficial}`);
    }
    if (
      slugifyGeo(c.nombre) === 'asuncion' &&
      c.departamento_codigo_oficial === '11'
    ) {
      errors.push('Asunción no debe asignarse al departamento Central (11).');
    }
    const norm = c.nombre.trim().toLowerCase();
    if (!namesToDepts.has(norm)) namesToDepts.set(norm, new Set());
    namesToDepts.get(norm)!.add(c.departamento_codigo_oficial);
  }

  const homonyms = Array.from(namesToDepts.entries())
    .filter(([, depts]) => depts.size > 1)
    .map(([nombre, depts]) => ({
      nombre,
      departamentos: Array.from(depts).sort(),
    }));

  const docCodes = new Set<string>();
  for (const t of dataset.tiposDocumento) {
    if (!t.codigo.trim() || t.codigo.length > 10) {
      errors.push(`Código de tipo de documento inválido: "${t.codigo}"`);
    }
    if (docCodes.has(t.codigo.toUpperCase())) {
      errors.push(`Código de tipo de documento duplicado: "${t.codigo}"`);
    }
    docCodes.add(t.codigo.toUpperCase());
  }

  return { errors, homonyms };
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

const emptyStats = (expected: number): GeoTableStats => ({
  expected,
  inserted: 0,
  existing: 0,
  skipped: 0,
  conflicts: [],
});

export async function preflightGeo(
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
  const placeholders = GEO_REQUIRED_TABLES.map(() => '?').join(', ');
  const tables = readCount(
    await db.query(
      'SELECT COUNT(*) AS total FROM information_schema.tables ' +
        `WHERE table_schema = DATABASE() AND table_name IN (${placeholders})`,
      GEO_REQUIRED_TABLES,
    ),
  );
  if (tables !== GEO_REQUIRED_TABLES.length) {
    throw new Error(
      'Faltan tablas geográficas o tipos_documento (migraciones 01/02).',
    );
  }
}

export async function applyGeoDataset(
  db: SeedExecutor,
  dataset: GeoDataset,
): Promise<Omit<GeoSeedReport, 'mode' | 'database' | 'homonyms'>> {
  const paises = emptyStats(dataset.paises.length);
  const departamentos = emptyStats(dataset.departamentos.length);
  const ciudades = emptyStats(dataset.ciudades.length);
  const tipos_documento = emptyStats(dataset.tiposDocumento.length);

  await db.query('START TRANSACTION');
  try {
    for (const p of dataset.paises) {
      const r = await db.query(
        'INSERT INTO `paises` (`nombre`, `codigo_aplicacion`, `codigo_oficial`) ' +
          'SELECT ?, ?, ? FROM DUAL WHERE NOT EXISTS (' +
          'SELECT 1 FROM `paises` WHERE `codigo_aplicacion` = ? OR `codigo_oficial` = ? OR `nombre` = ?)',
        [
          p.nombre,
          p.codigo_aplicacion,
          p.codigo_oficial,
          p.codigo_aplicacion,
          p.codigo_oficial,
          p.nombre,
        ],
      );
      const n = affectedRows(r);
      if (n === 1) paises.inserted++;
      else if (n === 0) paises.existing++;
      else paises.conflicts.push(p.codigo_aplicacion);
    }

    for (const d of dataset.departamentos) {
      const r = await db.query(
        'INSERT INTO `departamentos` (`nombre`, `pais_id`, `codigo_aplicacion`, `codigo_oficial`, `tipo`) ' +
          'SELECT ?, p.`id`, ?, ?, ? FROM `paises` p ' +
          'WHERE p.`codigo_aplicacion` = ? AND NOT EXISTS (' +
          'SELECT 1 FROM `departamentos` x WHERE x.`pais_id` = p.`id` AND (x.`codigo_aplicacion` = ? OR x.`codigo_oficial` = ?))',
        [
          d.nombre,
          d.codigo_aplicacion,
          d.codigo_oficial,
          d.tipo,
          d.pais_codigo_aplicacion,
          d.codigo_aplicacion,
          d.codigo_oficial,
        ],
      );
      const n = affectedRows(r);
      if (n === 1) departamentos.inserted++;
      else if (n === 0) departamentos.existing++;
      else departamentos.conflicts.push(d.codigo_oficial);
    }

    for (const c of dataset.ciudades) {
      const r = await db.query(
        'INSERT INTO `ciudades` (`nombre`, `departamento_id`, `codigo_aplicacion`, `codigo_oficial`) ' +
          'SELECT ?, d.`id`, ?, ? FROM `departamentos` d ' +
          'JOIN `paises` p ON p.`id` = d.`pais_id` AND p.`codigo_aplicacion` = ? ' +
          'WHERE d.`codigo_oficial` = ? AND NOT EXISTS (' +
          'SELECT 1 FROM `ciudades` x WHERE x.`departamento_id` = d.`id` AND (x.`codigo_aplicacion` = ? OR x.`codigo_oficial` = ?))',
        [
          c.nombre,
          c.codigo_aplicacion,
          c.codigo_oficial,
          'py',
          c.departamento_codigo_oficial,
          c.codigo_aplicacion,
          c.codigo_oficial,
        ],
      );
      const n = affectedRows(r);
      if (n === 1) ciudades.inserted++;
      else if (n === 0) ciudades.existing++;
      else ciudades.conflicts.push(c.codigo_oficial);
    }

    for (const t of dataset.tiposDocumento) {
      const r = await db.query(
        'INSERT INTO `tipos_documento` (`codigo`, `nombre`) ' +
          'SELECT ?, ? FROM DUAL WHERE NOT EXISTS (' +
          'SELECT 1 FROM `tipos_documento` WHERE `codigo` = ? OR `nombre` = ?)',
        [t.codigo, t.nombre, t.codigo, t.nombre],
      );
      const n = affectedRows(r);
      if (n === 1) tipos_documento.inserted++;
      else if (n === 0) tipos_documento.existing++;
      else tipos_documento.conflicts.push(t.codigo);
    }

    const totalConflicts =
      paises.conflicts.length +
      departamentos.conflicts.length +
      ciudades.conflicts.length +
      tipos_documento.conflicts.length;
    if (totalConflicts > 0) {
      throw new Error(`Conflictos detectados al sembrar: ${totalConflicts}`);
    }

    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  }

  return { paises, departamentos, ciudades, tipos_documento };
}

export async function runGeoSeeds(
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  connector: SeedConnector = typeormConnector,
  log: (line: string) => void = console.log,
): Promise<GeoSeedReport> {
  const options = parseGeoArgs(argv);
  const dataset = loadDefaultGeoDataset(options.districtsFile);
  const { errors, homonyms } = validateGeoDataset(dataset);
  if (errors.length > 0) {
    throw new Error(`Dataset geográfico inválido: ${errors.join('; ')}`);
  }

  if (options.mode === 'dry-run') {
    log(
      `dry-run: paises=${dataset.paises.length}, departamentos=${dataset.departamentos.length} (17 + Asunción capital), ` +
        `ciudades=${dataset.ciudades.length}, tipos_documento=${dataset.tiposDocumento.length}, homónimos=${homonyms.length}.`,
    );
    return {
      mode: 'dry-run',
      paises: emptyStats(dataset.paises.length),
      departamentos: emptyStats(dataset.departamentos.length),
      ciudades: emptyStats(dataset.ciudades.length),
      tipos_documento: emptyStats(dataset.tiposDocumento.length),
      homonyms,
    };
  }

  const database = options.database!;
  const conn = await connector(connectionConfigFromEnv(env, database));
  try {
    await preflightGeo(conn, database);
    const stats = await applyGeoDataset(conn, dataset);
    log(
      `apply en ${database}: paises +${stats.paises.inserted}/${stats.paises.existing}ex, ` +
        `departamentos +${stats.departamentos.inserted}/${stats.departamentos.existing}ex, ` +
        `ciudades +${stats.ciudades.inserted}/${stats.ciudades.existing}ex, ` +
        `tipos_documento +${stats.tipos_documento.inserted}/${stats.tipos_documento.existing}ex.`,
    );
    return {
      mode: 'apply',
      database,
      ...stats,
      homonyms,
    };
  } finally {
    await conn.close();
  }
}

if (require.main === module) {
  runGeoSeeds(process.argv.slice(2), process.env).catch((error: Error) => {
    console.error(`Seeds geográficos abortados: ${error.message}`);
    process.exit(1);
  });
}
