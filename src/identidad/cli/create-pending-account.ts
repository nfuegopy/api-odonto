/**
 * OD-006 V1-2a — CLI para crear una cuenta pendiente y enviar el correo de activación.
 *
 *   --dry-run (por defecto)  valida argumentos, sin conexión ni correo.
 *   --create                 crea Persona + Usuario pending_email + token y envía el correo.
 *   --resend                 rota el token de una cuenta aún pendiente y reenvía.
 * --create/--resend exigen --database=<base> --confirm=<base> (comparado con DATABASE()).
 *
 * Variables del proceso (no lee api/.env):
 *   BOOTSTRAP_DB_HOST/PORT/USER/PASSWORD   conexión (root no permitido)
 *   BOOTSTRAP_FRONTEND_URL                 origen del enlace /activar-cuenta
 *   BOOTSTRAP_MAIL_HOST/PORT/FROM          SMTP local (por defecto 127.0.0.1:1125)
 *   ACCOUNT_ACTIVATION_TTL_MINUTES         vencimiento (5–1440; por defecto 1440)
 *
 * Solo envía a un servidor SMTP en loopback (Mailpit): no hay correo real.
 * No asigna roles: el privilegio de plataforma es otra acción (bootstrap:platform-admin).
 */
import {
  PendingAccountRejected,
  parsePendingAccountArgs,
  runPendingAccount,
  type ActivationMailer,
  type PendingAccountResult,
} from '../pending-account.service';
import {
  bootstrapConnectionConfig,
  typeormBootstrapConnector,
  type BootstrapConnector,
} from './bootstrap-platform-admin';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);

export interface LocalMailConfig {
  host: string;
  port: number;
  from: string;
}

export interface BootstrapMailConfig extends LocalMailConfig {
  isRemote: boolean;
  secure: boolean;
  requireTLS: boolean;
  auth?: { user: string; pass: string };
}

export function localMailConfig(env: NodeJS.ProcessEnv): LocalMailConfig {
  const host = (env.BOOTSTRAP_MAIL_HOST ?? '127.0.0.1').trim();
  if (!LOOPBACK_HOSTS.has(host))
    throw new Error(
      'Solo se permite SMTP local (loopback) hasta autorizar correo real.',
    );
  const port = Number(env.BOOTSTRAP_MAIL_PORT ?? 1125);
  if (!Number.isInteger(port) || port <= 0)
    throw new Error('BOOTSTRAP_MAIL_PORT inválido.');
  return {
    host,
    port,
    from: env.BOOTSTRAP_MAIL_FROM?.trim() || 'no-reply@odontologia.invalid',
  };
}

/**
 * Configuración SMTP para el CLI de cuentas pendientes:
 * - Si el host es loopback (`127.0.0.1`, `localhost`, `::1`): conserva Mailpit local.
 * - Si el host es remoto (p. ej. SMTP de Hostinger): exige credenciales, `FROM`
 *   explícito y TLS verificado (`rejectUnauthorized: true`, min TLS 1.2).
 */
export function bootstrapMailConfig(
  env: NodeJS.ProcessEnv,
): BootstrapMailConfig {
  const host = (env.BOOTSTRAP_MAIL_HOST ?? '127.0.0.1').trim();
  const isLocal = LOOPBACK_HOSTS.has(host);

  if (isLocal) {
    const local = localMailConfig(env);
    return {
      ...local,
      isRemote: false,
      secure: false,
      requireTLS: false,
    };
  }

  const rawPort = env.BOOTSTRAP_MAIL_PORT?.trim();
  const port = rawPort ? Number(rawPort) : 465;
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error('BOOTSTRAP_MAIL_PORT inválido.');
  }

  const from = env.BOOTSTRAP_MAIL_FROM?.trim() ?? '';
  if (!from) {
    throw new Error('BOOTSTRAP_MAIL_FROM es obligatorio para SMTP remoto.');
  }

  const user = env.BOOTSTRAP_MAIL_USER?.trim() ?? '';
  const pass = env.BOOTSTRAP_MAIL_PASS ?? '';
  if (!user || !pass) {
    throw new Error(
      'Faltan BOOTSTRAP_MAIL_USER / BOOTSTRAP_MAIL_PASS para SMTP remoto.',
    );
  }

  const rawSecure = env.BOOTSTRAP_MAIL_SECURE?.trim().toLowerCase();
  if (
    rawSecure !== undefined &&
    rawSecure !== '' &&
    rawSecure !== 'true' &&
    rawSecure !== 'false'
  ) {
    throw new Error('BOOTSTRAP_MAIL_SECURE inválido (use "true" o "false").');
  }
  const secure =
    rawSecure === undefined || rawSecure === ''
      ? port === 465
      : rawSecure === 'true';

  return {
    host,
    port,
    from,
    isRemote: true,
    secure,
    requireTLS: !secure,
    auth: { user, pass },
  };
}

export async function nodemailerLocalMailer(
  config: LocalMailConfig,
): Promise<ActivationMailer> {
  const nodemailer = await import('nodemailer');
  const transport = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: false,
    ignoreTLS: true,
  });
  return {
    send: async (mail) => {
      await transport.sendMail({ from: config.from, ...mail });
    },
  };
}

export async function nodemailerBootstrapMailer(
  config: BootstrapMailConfig,
): Promise<ActivationMailer> {
  if (!config.isRemote) {
    return nodemailerLocalMailer(config);
  }
  const nodemailer = await import('nodemailer');
  const transport = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    requireTLS: config.requireTLS,
    ignoreTLS: false,
    auth: config.auth,
    tls: {
      rejectUnauthorized: true,
      minVersion: 'TLSv1.2',
      servername: config.host,
    },
  });
  return {
    send: async (mail) => {
      await transport.sendMail({ from: config.from, ...mail });
    },
  };
}

export async function main(
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  connector: BootstrapConnector = typeormBootstrapConnector,
  mailerFactory: (
    c: BootstrapMailConfig,
  ) => Promise<ActivationMailer> = nodemailerBootstrapMailer,
  log: (line: string) => void = console.log,
): Promise<PendingAccountResult> {
  const options = parsePendingAccountArgs(argv);
  if (options.mode === 'dry-run') {
    log(
      'dry-run: sin conexión ni correo. Con --create se crearía la persona y el usuario ' +
        'pending_email (sin contraseña utilizable ni roles), un token de activación y se ' +
        'enviaría el correo de activación.',
    );
    return { outcome: 'planned' };
  }
  const mailConfig = bootstrapMailConfig(env);
  const mailer = await mailerFactory(mailConfig);
  const conn = await connector(
    bootstrapConnectionConfig(env, options.database!),
  );
  try {
    const ttl = env.ACCOUNT_ACTIVATION_TTL_MINUTES;
    const result = await runPendingAccount(conn, options, {
      mailer,
      frontendUrl: env.BOOTSTRAP_FRONTEND_URL ?? '',
      ttlMinutes: ttl && /^\d+$/.test(ttl) ? Number(ttl) : undefined,
      log,
    });
    const destino = mailConfig.isRemote ? 'SMTP remoto' : 'buzón local';
    log(
      result.mailed
        ? `Correo de activación enviado vía ${destino} (user_id=${result.userId}).`
        : `No se pudo enviar el correo: token revocado. Use --resend (user_id=${result.userId}).`,
    );
    return result;
  } finally {
    await conn.close();
  }
}

if (require.main === module) {
  main(process.argv.slice(2), process.env).catch((error: Error) => {
    const kind =
      error instanceof PendingAccountRejected ? 'Rechazado' : 'Abortado';
    console.error(`${kind}: ${error.message}`);
    process.exit(1);
  });
}
