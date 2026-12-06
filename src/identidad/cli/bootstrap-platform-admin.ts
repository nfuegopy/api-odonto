/**
 * OD-006 V1-2 — CLI manual del primer `platform_admin`. Sin ruta HTTP equivalente.
 *
 * Modos:
 *   --dry-run (por defecto)  valida argumentos e imprime el plan, SIN conectar.
 *   --check                  solo lectura: informa si el usuario es elegible.
 *   --apply                  pide escribir el correo y asigna en una transacción.
 * --check/--apply exigen --database=<base> --confirm=<base> (se compara con DATABASE()).
 *
 * Credenciales SOLO por variables del proceso BOOTSTRAP_DB_HOST/PORT/USER/PASSWORD;
 * no lee api/.env (evita apuntar por error a otra base). root no está permitido.
 *
 * Uso (desde sistema-odontologico/api, tras `npm run build`):
 *   npm run bootstrap:platform-admin -- --email=<correo>
 *   BOOTSTRAP_DB_USER=... BOOTSTRAP_DB_PASSWORD=... npm run bootstrap:platform-admin -- \
 *     --check --email=<correo> --database=<base> --confirm=<base>
 */
import { createInterface } from 'readline/promises';
import {
  BootstrapRejected,
  parseBootstrapArgs,
  runBootstrap,
  type BootstrapResult,
} from '../platform-admin-bootstrap.service';
import type { BootstrapExecutor } from '../platform-admin-bootstrap.service';

/** Conexión propia (la regla de V1-1 impide importar el runner de seeds). */
export interface BootstrapConnection extends BootstrapExecutor {
  close(): Promise<void>;
}

export interface BootstrapConnectionConfig {
  host: string;
  port: number;
  username: string;
  password: string;
  database: string;
}

export type BootstrapConnector = (
  config: BootstrapConnectionConfig,
) => Promise<BootstrapConnection>;

export const typeormBootstrapConnector: BootstrapConnector = async (config) => {
  // Import diferido: dry-run y pruebas no cargan el driver.
  const { DataSource } = await import('typeorm');
  const ds = new DataSource({
    type: 'mysql',
    ...config,
    entities: [],
    migrations: [],
    synchronize: false,
    migrationsRun: false,
    timezone: 'Z',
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

export function bootstrapConnectionConfig(
  env: NodeJS.ProcessEnv,
  database: string,
): BootstrapConnectionConfig {
  const user = env.BOOTSTRAP_DB_USER;
  const password = env.BOOTSTRAP_DB_PASSWORD;
  if (!user || !password)
    throw new Error(
      'Faltan BOOTSTRAP_DB_USER / BOOTSTRAP_DB_PASSWORD en el entorno.',
    );
  if (user === 'root') throw new Error('root no está permitido.');
  const port = Number(env.BOOTSTRAP_DB_PORT ?? 3306);
  if (!Number.isInteger(port) || port <= 0)
    throw new Error('BOOTSTRAP_DB_PORT inválido.');
  return {
    host: env.BOOTSTRAP_DB_HOST ?? '127.0.0.1',
    port,
    username: user,
    password,
    database,
  };
}

/** Confirmación interactiva: exige TTY y que se escriba el correo exacto. */
export async function promptEmailConfirmation(email: string): Promise<boolean> {
  if (!process.stdin.isTTY) return false;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const typed = await rl.question(
      'Escriba el correo del usuario para confirmar la asignación de platform_admin: ',
    );
    return typed.trim().toLowerCase() === email;
  } finally {
    rl.close();
  }
}

export async function main(
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  connector: BootstrapConnector = typeormBootstrapConnector,
  confirmEmail: (email: string) => Promise<boolean> = promptEmailConfirmation,
  log: (line: string) => void = console.log,
): Promise<BootstrapResult> {
  const options = parseBootstrapArgs(argv);
  if (options.mode === 'dry-run') {
    log(
      'dry-run: sin conexión. Con --apply se verificaría: rol platform_admin en el ' +
        'catálogo, cero platform_admin activos, usuario existente, activo y verificado; ' +
        'luego se insertaría la asignación activa y se incrementaría authz_version.',
    );
    return runBootstrap({ query: () => Promise.resolve([]) }, options, {
      confirmEmail,
      audit: log,
    });
  }
  const conn = await connector(
    bootstrapConnectionConfig(env, options.database!),
  );
  try {
    const result = await runBootstrap(conn, options, {
      confirmEmail,
      audit: log,
    });
    const messages: Record<BootstrapResult['outcome'], string> = {
      planned: 'Plan generado.',
      eligible: `Elegible (user_id=${result.userId}). Sin cambios: use --apply.`,
      assigned: `platform_admin asignado (user_id=${result.userId}).`,
      already_bootstrapped:
        'Ya existe un platform_admin activo. Sin cambios (el bootstrap solo actúa con cero).',
    };
    log(messages[result.outcome]);
    return result;
  } finally {
    await conn.close();
  }
}

if (require.main === module) {
  main(process.argv.slice(2), process.env).catch((error: Error) => {
    const kind = error instanceof BootstrapRejected ? 'Rechazado' : 'Abortado';
    console.error(`${kind}: ${error.message}`);
    process.exit(1);
  });
}
