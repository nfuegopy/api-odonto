import { join, resolve } from 'path';
import { DataSource } from 'typeorm';
import { verifySchemaReadiness } from '../schema-readiness';
import { EXPECTED_BASELINE_MIGRATIONS } from '../baseline.registry';
import {
  resolveMysqlPoolExtraOptions,
  resolveMysqlSslOption,
} from '../mysql-connection.options';
import { createUtcMysqlDriver } from '../utc-mysql-driver';

/**
 * D-02 — CLI explícito y seguro para verificar y aplicar migraciones versionadas.
 *
 * Modos:
 *   --check                                     Solo lectura: verifica esquema y matriz de roles.
 *   --database=<db> --confirm=<db>              Dry-run: lista migraciones pendientes sin ejecutar.
 *   --apply --database=<db> --confirm=<db>      Ejecuta migraciones pendientes en orden y verifica roles.
 *
 * Orden recomendado en despliegue:
 *   1. Backup cifrado/verificable de la base destino.
 *   2. `npm run db:check` (o dry-run).
 *   3. `npm run db:migrate -- --apply --database=<db> --confirm=<db>`.
 *   4. Verificación de roles y permisos (automática al final).
 *   5. Arranque de la API (con SCHEMA_CHECK_MODE=strict) y healthchecks.
 *
 * Nunca imprime credenciales ni URLs de conexión.
 */
function parseArgs(argv: readonly string[]) {
  const get = (prefix: string) =>
    argv.find((a) => a.startsWith(prefix))?.slice(prefix.length) ?? null;
  return {
    check: argv.includes('--check'),
    apply: argv.includes('--apply'),
    database: get('--database='),
    confirm: get('--confirm='),
  };
}

async function reportCatalog(ds: DataSource) {
  const roles = (await ds.query(
    'SELECT r.code, r.name, COUNT(rp.permission_id) AS perms ' +
      'FROM `clinic_roles` r ' +
      'LEFT JOIN `clinic_role_permissions` rp ON rp.role_id = r.id ' +
      'GROUP BY r.id ORDER BY r.code',
  )) as Array<{ code: string; name: string; perms: string | number }>;
  const perms = (await ds.query(
    'SELECT COUNT(*) AS total FROM `clinic_permissions`',
  )) as Array<{ total: string | number }>;
  console.log(
    `[db] clinic_permissions=${Number(perms[0]?.total ?? 0)} | clinic_roles=${JSON.stringify(roles)}`,
  );
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const dbName = process.env.DB_DATABASE?.trim() ?? '';

  if (!dbName) {
    console.error('[db] Falta la variable de entorno DB_DATABASE.');
    process.exit(1);
  }

  if (!args.check) {
    if (!args.database || !args.confirm) {
      console.error(
        '[db] Abortado: especificá --database=<nombre> --confirm=<nombre> (o usá --check para solo lectura).',
      );
      process.exit(1);
    }
    if (args.database !== args.confirm) {
      console.error(
        '[db] Abortado: --database y --confirm no coinciden.',
      );
      process.exit(1);
    }
    if (args.database !== dbName) {
      console.error(
        `[db] Abortado: --database="${args.database}" no coincide con DB_DATABASE="${dbName}".`,
      );
      process.exit(1);
    }
  }

  const migrationsDir = resolve(__dirname, '../migrations');
  const migrationClasses = EXPECTED_BASELINE_MIGRATIONS.map((m) => {
    const modPath = join(
      migrationsDir,
      m.fileName.replace(/\.ts$/, ''),
    );
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require(modPath) as Record<string, unknown>;
    const cls = mod[m.className];
    if (typeof cls !== 'function') {
      throw new Error(
        `No se encontró la clase de migración ${m.className} en ${m.fileName}.`,
      );
    }
    return cls;
  });

  const host = process.env.DB_HOST?.trim() || '127.0.0.1';
  const ssl = resolveMysqlSslOption({ ...process.env, DB_HOST: host });
  const extra = resolveMysqlPoolExtraOptions(process.env, 1);

  const ds = new DataSource({
    type: 'mysql',
    connectorPackage: 'mysql2',
    driver: createUtcMysqlDriver(),
    host,
    port: Number(process.env.DB_PORT || 3306),
    username: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    database: dbName,
    charset: 'utf8mb4',
    timezone: 'Z',
    ...(ssl ? { ssl } : {}),
    extra,
    migrations: migrationClasses as never,
    synchronize: false,
    migrationsRun: false,
  });

  await ds.initialize();
  try {
    const before = await verifySchemaReadiness(ds);
    console.log(`[db] ${before.message}`);

    if (args.check) {
      if (before.ok) {
        await reportCatalog(ds);
      }
      process.exitCode = before.ok ? 0 : 1;
      return;
    }

    if (!args.apply) {
      console.log(
        `[db] Dry-run completado. Migraciones esperadas: ${EXPECTED_BASELINE_MIGRATIONS.length}, pendientes: ${before.missingMigrations.length}. Usá --apply para ejecutarlas.`,
      );
      return;
    }

    const applied = await ds.runMigrations({ transaction: 'each' });
    console.log(
      `[db] Migraciones aplicadas (${applied.length}): ${applied.map((m) => m.name).join(', ') || 'ninguna'}.`,
    );

    const after = await verifySchemaReadiness(ds);
    console.log(`[db] ${after.message}`);
    if (!after.ok) {
      process.exitCode = 1;
      return;
    }
    await reportCatalog(ds);
  } finally {
    await ds.destroy();
  }
}

main().catch((err: unknown) => {
  const msg = err instanceof Error ? err.message : 'Error desconocido.';
  console.error(`[db] Error operativo: ${msg}`);
  process.exit(1);
});
