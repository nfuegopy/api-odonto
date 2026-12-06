import {
  EMAIL_BRAND,
  accountActivationEmail,
  assertSafeLink,
  clinicInvitationEmail,
  emailVerificationEmail,
  escapeEmailHtml,
  formatExpiry,
  passwordResetEmail,
} from './email-templates';
import { SmtpEmailProvider } from '../providers/smtp-email.provider';

const expiresAt = new Date('2026-12-08T15:00:00.000Z');
const url = 'https://app.example.test/invitacion#token=abc123';

const invitation = () =>
  clinicInvitationEmail({
    recipientName: 'Ana',
    clinicName: 'Clínica Sonrisa',
    roleNames: ['Administrador de clínica', 'Odontólogo'],
    invitedByName: 'Plataforma',
    acceptUrl: url,
    expiresAt,
    needsPassword: true,
  });

describe('email templates', () => {
  it('invitation shows recipient, clinic, roles, expiry and a safe link in HTML and text', () => {
    const mail = invitation();
    expect(mail.subject).toBe(
      `Invitación a Clínica Sonrisa — ${EMAIL_BRAND.name}`,
    );
    for (const part of [
      'Ana',
      'Clínica Sonrisa',
      'Administrador de clínica, Odontólogo',
      'Roles',
      formatExpiry(expiresAt),
      'crear tu contraseña',
    ]) {
      expect(mail.html).toContain(escapeEmailHtml(part));
      expect(mail.text).toContain(part);
    }
    expect(mail.html).toContain(`href="${escapeEmailHtml(url)}"`);
    expect(mail.text).toContain(`Aceptar invitación: ${url}`);
  });

  it('existing account invitation does not ask to create a password', () => {
    const mail = clinicInvitationEmail({
      recipientName: 'Ana',
      clinicName: 'B',
      roleNames: ['Odontólogo'],
      invitedByName: 'Admin A',
      acceptUrl: url,
      expiresAt,
      needsPassword: false,
    });
    expect(mail.text).toContain('Rol: Odontólogo');
    expect(mail.text).not.toContain('crear tu contraseña');
    expect(mail.text).toContain('contraseña de siempre');
  });

  it('requires at least one role', () => {
    expect(() =>
      clinicInvitationEmail({
        recipientName: 'A',
        clinicName: 'B',
        roleNames: [],
        invitedByName: 'C',
        acceptUrl: url,
        expiresAt,
        needsPassword: false,
      }),
    ).toThrow('roles');
  });

  it('escapes every dynamic value against HTML injection', () => {
    const evil = '<img src=x onerror=alert(1)>"\'&';
    const mail = clinicInvitationEmail({
      recipientName: evil,
      clinicName: evil,
      roleNames: [evil],
      invitedByName: evil,
      acceptUrl: url,
      expiresAt,
      needsPassword: true,
    });
    expect(mail.html).not.toContain('<img');
    expect(mail.html).not.toContain('onerror=alert(1)>');
    expect(mail.html).toContain(
      '&lt;img src=x onerror=alert(1)&gt;&quot;&#39;&amp;',
    );
  });

  it.each(['javascript:alert(1)', 'data:text/html,x', '/relativo', 'no url'])(
    'refuses unsafe link %s',
    (bad) => {
      expect(() => assertSafeLink(bad)).toThrow('Enlace');
      expect(() =>
        emailVerificationEmail({
          recipientName: 'A',
          verifyUrl: bad,
          expiresAt,
        }),
      ).toThrow('Enlace');
    },
  );

  it('is email-client friendly: tables, inline styles, no external assets or scripts', () => {
    for (const mail of [
      invitation(),
      accountActivationEmail({
        recipientName: 'A',
        activationUrl: url,
        expiresAt,
      }),
      emailVerificationEmail({ recipientName: 'A', verifyUrl: url, expiresAt }),
      passwordResetEmail({ recipientName: 'A', code: 'COD-1', expiresAt }),
    ]) {
      expect(mail.html.startsWith('<!doctype html>')).toBe(true);
      expect(mail.html).toContain('role="presentation"');
      expect(mail.html).toContain('max-width:600px');
      expect(mail.html).toContain('name="color-scheme"');
      expect(mail.html).not.toMatch(/<script|<link|<style|<img|@import/i);
      expect(mail.text).not.toMatch(/<[a-z]/i);
      expect(mail.text).toContain(EMAIL_BRAND.name);
      expect(mail.subject).toContain(EMAIL_BRAND.name);
    }
  });

  it('password reset keeps the current code contract and has no link', () => {
    const mail = passwordResetEmail({
      recipientName: 'Ana',
      code: 'abc_DEF-123',
      expiresAt,
    });
    expect(mail.html).toContain('abc_DEF-123');
    expect(mail.text).toContain('Código de recuperación: abc_DEF-123');
    expect(mail.html).not.toContain('href=');
    expect(mail.html).not.toMatch(/IVA/);
  });

  it('formats expiry in Paraguay time by default', () => {
    expect(formatExpiry(new Date('2026-12-08T15:00:00.000Z'))).toContain(
      '12:00',
    );
  });
});

describe('SMTP provider sends the plain-text part only when provided', () => {
  it('adds text alongside html', async () => {
    const sendMail = jest.fn().mockResolvedValue({});
    const provider = new SmtpEmailProvider({ sendMail } as never);
    await provider.sendEmail('a@example.test', 's', '<p>h</p>', 'h');
    expect(sendMail).toHaveBeenCalledWith({
      to: 'a@example.test',
      subject: 's',
      html: '<p>h</p>',
      text: 'h',
    });
    await provider.sendEmail('a@example.test', 's', '<p>h</p>');
    expect(sendMail).toHaveBeenLastCalledWith({
      to: 'a@example.test',
      subject: 's',
      html: '<p>h</p>',
    });
  });
});
