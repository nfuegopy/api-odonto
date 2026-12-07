import type { ConfigService } from '@nestjs/config';

export interface MailTransportOptions {
  host: string | undefined;
  port: number | undefined;
  secure: boolean;
  auth?: { user: string; pass: string };
  tls: { rejectUnauthorized: boolean };
}

/**
 * Transporte SMTP de la API a partir de MAIL_*.
 *
 * `auth` se incluye SOLO si MAIL_USER tiene valor. Con usuario vacío, nodemailer
 * intentaba autenticarse con credenciales vacías cuando el servidor anuncia AUTH
 * (Mailpit con --smtp-auth-accept-any) y fallaba con EAUTH "Missing credentials for
 * PLAIN": el código de recuperación se creaba pero el correo nunca salía (07/12/2026).
 */
export function buildMailTransportOptions(
  config: Pick<ConfigService, 'get'>,
): MailTransportOptions {
  const user = (config.get<string>('MAIL_USER') ?? '').trim();
  const pass = config.get<string>('MAIL_PASS') ?? '';
  const rawPort = config.get<string | number>('MAIL_PORT');
  const port =
    rawPort === undefined || rawPort === '' ? undefined : Number(rawPort);
  return {
    host: config.get<string>('MAIL_HOST'),
    port: Number.isInteger(port) ? port : undefined,
    // true para 465 (SSL implícito); false para 587/1125 (texto plano o STARTTLS).
    secure: config.get<string>('MAIL_SECURE') === 'true',
    ...(user ? { auth: { user, pass } } : {}),
    tls: {
      rejectUnauthorized: config.get<string>('MAIL_IGNORE_TLS') !== 'true',
    },
  };
}
