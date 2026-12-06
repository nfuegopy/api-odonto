/**
 * Plantillas de correo transaccional del sistema odontológico (EMAIL-TPL).
 *
 * - Funciones puras: no envían nada ni leen configuración. Devuelven
 *   `{ subject, html, text }`; el proveedor decide el transporte.
 * - HTML compatible con clientes de correo: tablas, estilos inline, ancho máximo de
 *   600 px, sin imágenes externas, CSS ni scripts remotos. La marca se arma con texto
 *   y color, así se ve aunque el cliente bloquee imágenes.
 * - Todo valor dinámico se escapa. Los enlaces solo se aceptan con http(s).
 * - Versión de texto plano equivalente en cada correo.
 * - Los tokens solo viajan dentro del enlace o código del propio correo; estas
 *   funciones nunca registran nada.
 */

export const EMAIL_BRAND = Object.freeze({
  name: 'Sistema Odontológico',
  tagline: 'Gestión clínica odontológica',
  primary: '#0f766e',
  primaryDark: '#115e59',
  text: '#1f2937',
  muted: '#6b7280',
  background: '#f3f6f6',
});

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

export function escapeEmailHtml(
  value: string | number | null | undefined,
): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Acepta solo URLs absolutas http(s); cualquier otra cosa aborta el render. */
export function assertSafeLink(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('Enlace de correo inválido.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:')
    throw new Error('Enlace de correo inválido.');
  return parsed.toString();
}

/** Fecha legible en español, en la zona de la clínica (Paraguay por defecto). */
export function formatExpiry(
  date: Date,
  timeZone = 'America/Asuncion',
): string {
  return new Intl.DateTimeFormat('es-PY', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone,
  }).format(date);
}

interface LayoutInput {
  subject: string;
  preheader: string;
  greetingName: string;
  paragraphs: string[];
  details?: Array<[string, string]>;
  action?: { label: string; url: string };
  code?: { label: string; value: string };
  notice?: string;
}

function renderLayout(input: LayoutInput): RenderedEmail {
  const b = EMAIL_BRAND;
  const e = escapeEmailHtml;
  const url = input.action ? assertSafeLink(input.action.url) : null;

  const paragraphs = input.paragraphs
    .map(
      (p) =>
        `<p style="margin:0 0 16px 0;font-size:16px;line-height:24px;color:${b.text};">${e(p)}</p>`,
    )
    .join('');
  const details = input.details?.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 24px 0;border-collapse:collapse;">${input.details
        .map(
          ([k, v]) =>
            `<tr><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;font-size:14px;color:${b.muted};width:40%;">${e(k)}</td>` +
            `<td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;font-size:14px;color:${b.text};font-weight:bold;">${e(v)}</td></tr>`,
        )
        .join('')}</table>`
    : '';
  const button = url
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px 0;"><tr>` +
      `<td style="border-radius:6px;background:${b.primary};">` +
      `<a href="${e(url)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:14px 28px;font-size:16px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:6px;">${e(input.action!.label)}</a>` +
      `</td></tr></table>` +
      `<p style="margin:0 0 16px 0;font-size:13px;line-height:20px;color:${b.muted};">Si el botón no funciona, copiá este enlace en el navegador:<br><span style="word-break:break-all;color:${b.primaryDark};">${e(url)}</span></p>`
    : '';
  const code = input.code
    ? `<div style="margin:8px 0 24px 0;padding:16px;background:#f0fdfa;border-left:4px solid ${b.primary};">` +
      `<p style="margin:0 0 8px 0;font-size:12px;color:${b.muted};text-transform:uppercase;">${e(input.code.label)}</p>` +
      `<p style="margin:0;font-family:Consolas,Menlo,monospace;font-size:18px;font-weight:bold;color:${b.primaryDark};word-break:break-all;">${e(input.code.value)}</p></div>`
    : '';
  const notice = input.notice
    ? `<p style="margin:0;font-size:13px;line-height:20px;color:${b.muted};">${e(input.notice)}</p>`
    : '';

  const html = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">
<title>${e(input.subject)}</title></head>
<body style="margin:0;padding:0;background:${b.background};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${e(input.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${b.background};"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:8px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;">
<tr><td style="background:${b.primary};padding:20px 28px;">
<p style="margin:0;font-size:20px;font-weight:bold;color:#ffffff;">${e(b.name)}</p>
<p style="margin:4px 0 0 0;font-size:13px;color:#ccfbf1;">${e(b.tagline)}</p></td></tr>
<tr><td style="padding:28px;">
<p style="margin:0 0 16px 0;font-size:16px;line-height:24px;color:${b.text};">Hola <strong>${e(input.greetingName)}</strong>,</p>
${paragraphs}${details}${button}${code}${notice}
</td></tr>
<tr><td style="padding:16px 28px;background:#f9fafb;font-size:12px;line-height:18px;color:${b.muted};">
Este es un mensaje automático de ${e(b.name)}. Nunca te pediremos tu contraseña por correo.</td></tr>
</table></td></tr></table></body></html>`;

  const textParts = [
    `Hola ${input.greetingName},`,
    '',
    ...input.paragraphs.flatMap((p) => [p, '']),
    ...(input.details?.length
      ? [...input.details.map(([k, v]) => `${k}: ${v}`), '']
      : []),
    ...(url ? [`${input.action!.label}: ${url}`, ''] : []),
    ...(input.code ? [`${input.code.label}: ${input.code.value}`, ''] : []),
    ...(input.notice ? [input.notice, ''] : []),
    '--',
    `${b.name}. Nunca te pediremos tu contraseña por correo.`,
  ];
  return { subject: input.subject, html, text: textParts.join('\n') };
}

/* ---------------------------- Correos concretos ---------------------------- */

export interface ClinicInvitationInput {
  recipientName: string;
  clinicName: string;
  roleNames: string[];
  invitedByName: string;
  acceptUrl: string;
  expiresAt: Date;
  /** true si la cuenta aún no tiene contraseña: el enlace incluye definirla. */
  needsPassword: boolean;
}

export function clinicInvitationEmail(i: ClinicInvitationInput): RenderedEmail {
  if (!i.roleNames.length) throw new Error('La invitación requiere roles.');
  return renderLayout({
    subject: `Invitación a ${i.clinicName} — ${EMAIL_BRAND.name}`,
    preheader: `${i.invitedByName} te invitó a ${i.clinicName}.`,
    greetingName: i.recipientName,
    paragraphs: [
      `${i.invitedByName} te invitó a sumarte a ${i.clinicName} en ${EMAIL_BRAND.name}.`,
      i.needsPassword
        ? 'Al aceptar vas a confirmar tu correo y crear tu contraseña.'
        : 'Al aceptar, la clínica se agregará a tu cuenta actual. Iniciá sesión con tu contraseña de siempre.',
    ],
    details: [
      ['Clínica', i.clinicName],
      [i.roleNames.length > 1 ? 'Roles' : 'Rol', i.roleNames.join(', ')],
      ['Vence', formatExpiry(i.expiresAt)],
    ],
    action: { label: 'Aceptar invitación', url: i.acceptUrl },
    notice:
      'El enlace es personal y de un solo uso. Si no esperabas esta invitación, ignorá este correo: no se creará ningún acceso.',
  });
}

export interface AccountActivationInput {
  recipientName: string;
  activationUrl: string;
  expiresAt: Date;
}

/** Bienvenida y activación: la cuenta la creó un administrador; el usuario define su contraseña. */
export function accountActivationEmail(
  i: AccountActivationInput,
): RenderedEmail {
  return renderLayout({
    subject: `Activá tu cuenta — ${EMAIL_BRAND.name}`,
    preheader: 'Tu cuenta está lista: definí tu contraseña para entrar.',
    greetingName: i.recipientName,
    paragraphs: [
      `Te damos la bienvenida a ${EMAIL_BRAND.name}. Un administrador creó tu cuenta.`,
      'Para activarla, confirmá tu correo y definí tu contraseña desde el enlace.',
    ],
    details: [['Vence', formatExpiry(i.expiresAt)]],
    action: { label: 'Activar mi cuenta', url: i.activationUrl },
    notice:
      'El enlace es personal y de un solo uso. Si no reconocés esta cuenta, ignorá este correo.',
  });
}

export interface EmailVerificationInput {
  recipientName: string;
  verifyUrl: string;
  expiresAt: Date;
}

export function emailVerificationEmail(
  i: EmailVerificationInput,
): RenderedEmail {
  return renderLayout({
    subject: `Confirmá tu correo — ${EMAIL_BRAND.name}`,
    preheader: 'Confirmá tu dirección de correo para continuar.',
    greetingName: i.recipientName,
    paragraphs: [
      'Abrí el enlace y presioná Confirmar para verificar tu dirección de correo.',
    ],
    details: [['Vence', formatExpiry(i.expiresAt)]],
    action: { label: 'Confirmar mi correo', url: i.verifyUrl },
    notice: 'Si no solicitaste esta verificación, ignorá este correo.',
  });
}

export interface PasswordResetInput {
  recipientName: string;
  /** Contrato actual (OD-007): código que se pega en la pantalla de recuperación. */
  code: string;
  expiresAt: Date;
}

export function passwordResetEmail(i: PasswordResetInput): RenderedEmail {
  return renderLayout({
    subject: `Recuperación de contraseña — ${EMAIL_BRAND.name}`,
    preheader: 'Usá este código para restablecer tu contraseña.',
    greetingName: i.recipientName,
    paragraphs: [
      'Recibimos una solicitud para restablecer tu contraseña. Ingresá el código siguiente en la pantalla de recuperación.',
    ],
    code: { label: 'Código de recuperación', value: i.code },
    details: [['Vence', formatExpiry(i.expiresAt)]],
    notice:
      'Si no solicitaste el cambio, ignorá este correo: tu contraseña no se modificará.',
  });
}
