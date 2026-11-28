import { Logger } from '@nestjs/common';
import { MailerService } from '@nestjs-modules/mailer';
import {
  SmtpEmailProvider,
  SMTP_SEND_FAILURE_LOG,
  SMTP_SEND_SUCCESS_LOG,
} from './smtp-email.provider';

describe('SmtpEmailProvider (A4.2 — Seguridad y sanitización de logs SMTP)', () => {
  let provider: SmtpEmailProvider;
  let mailerService: { sendMail: jest.Mock };
  let logSpy: jest.SpyInstance;
  let errorSpy: jest.SpyInstance;
  let warnSpy: jest.SpyInstance;
  let debugSpy: jest.SpyInstance;
  let verboseSpy: jest.SpyInstance;

  const SENSITIVE_RECIPIENT = 'paciente.sensible+reset@example.test';
  const SENSITIVE_SUBJECT =
    'Recuperación de acceso — Token secreto 9f8e7d6c5b4a';
  const SENSITIVE_RESET_TOKEN = 'reset_token_ficticio_ultra_secreto_123456789';
  const SENSITIVE_RESET_LINK = `https://clinica.example.test/reset?token=${SENSITIVE_RESET_TOKEN}`;
  const SENSITIVE_SMTP_PASSWORD = 'smtp_password_credencial_ficticia_999';
  const SENSITIVE_HTML_BODY = `<p>Hola, tu código es <code>${SENSITIVE_RESET_TOKEN}</code> y enlace <a href="${SENSITIVE_RESET_LINK}">aquí</a>.</p>`;

  beforeEach(() => {
    mailerService = {
      sendMail: jest.fn(),
    };
    provider = new SmtpEmailProvider(
      mailerService as unknown as MailerService,
    );

    logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
    errorSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});
    warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    debugSpy = jest
      .spyOn(Logger.prototype, 'debug')
      .mockImplementation(() => {});
    verboseSpy = jest
      .spyOn(Logger.prototype, 'verbose')
      .mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  function collectAllLoggedText(): string {
    const allCalls = [
      ...logSpy.mock.calls,
      ...errorSpy.mock.calls,
      ...warnSpy.mock.calls,
      ...debugSpy.mock.calls,
      ...verboseSpy.mock.calls,
    ];
    return JSON.stringify(allCalls);
  }

  function assertLogsExcludeSensitivePayloads(extraSecrets: string[] = []): void {
    const serializedLogs = collectAllLoggedText();
    const forbidden = [
      SENSITIVE_RECIPIENT,
      'paciente.sensible',
      '@example.test',
      SENSITIVE_SUBJECT,
      SENSITIVE_RESET_TOKEN,
      SENSITIVE_RESET_LINK,
      SENSITIVE_SMTP_PASSWORD,
      SENSITIVE_HTML_BODY,
      ...extraSecrets,
    ];
    for (const secret of forbidden) {
      expect(serializedLogs).not.toContain(secret);
    }
  }

  it('envía el correo con el mailer simulado y registra un mensaje operativo genérico sin destinatario ni contenido', async () => {
    mailerService.sendMail.mockResolvedValue({ messageId: 'mock-id' });

    await expect(
      provider.sendEmail(
        SENSITIVE_RECIPIENT,
        SENSITIVE_SUBJECT,
        SENSITIVE_HTML_BODY,
      ),
    ).resolves.toBeUndefined();

    expect(mailerService.sendMail).toHaveBeenCalledTimes(1);
    expect(mailerService.sendMail).toHaveBeenCalledWith({
      to: SENSITIVE_RECIPIENT,
      subject: SENSITIVE_SUBJECT,
      html: SENSITIVE_HTML_BODY,
    });

    expect(logSpy).toHaveBeenCalledTimes(1);
    expect(logSpy).toHaveBeenCalledWith(SMTP_SEND_SUCCESS_LOG);
    expect(logSpy.mock.calls[0]).toHaveLength(1);
    expect(errorSpy).not.toHaveBeenCalled();

    assertLogsExcludeSensitivePayloads();
  });

  it('registra un error genérico sin destinatario, mensaje crudo, stack trace ni objeto serializado y propaga el fallo original', async () => {
    const smtpFailure = Object.assign(
      new Error(
        `535 Authentication failed for user=smtp_admin pass=${SENSITIVE_SMTP_PASSWORD} rcpt=${SENSITIVE_RECIPIENT} token=${SENSITIVE_RESET_TOKEN}`,
      ),
      {
        code: 'EAUTH',
        response: `550 RCPT TO:<${SENSITIVE_RECIPIENT}> rejected; body=${SENSITIVE_HTML_BODY}`,
        command: `AUTH PLAIN ${SENSITIVE_SMTP_PASSWORD}`,
      },
    );
    smtpFailure.stack = `Error: ${smtpFailure.message}\n    at SmtpTransport.login (/app/smtp.js:42:11)\n    token=${SENSITIVE_RESET_LINK}`;

    mailerService.sendMail.mockRejectedValue(smtpFailure);

    await expect(
      provider.sendEmail(
        SENSITIVE_RECIPIENT,
        SENSITIVE_SUBJECT,
        SENSITIVE_HTML_BODY,
      ),
    ).rejects.toBe(smtpFailure);

    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith(SMTP_SEND_FAILURE_LOG);
    // Verifica que no se pasen segundo o tercer argumento (stack o contexto con error serializado):
    expect(errorSpy.mock.calls[0]).toHaveLength(1);
    expect(logSpy).not.toHaveBeenCalled();

    assertLogsExcludeSensitivePayloads([
      '535 Authentication failed',
      '550 RCPT TO',
      'SmtpTransport.login',
      'EAUTH',
      'AUTH PLAIN',
    ]);
  });

  it('propaga rechazos no estándar (strings u objetos planos con secretos) sin serializarlos en el logger', async () => {
    const rawNonErrorObject = {
      recipient: SENSITIVE_RECIPIENT,
      authHeader: `Bearer ${SENSITIVE_RESET_TOKEN}`,
      smtpPass: SENSITIVE_SMTP_PASSWORD,
      html: SENSITIVE_HTML_BODY,
    };
    mailerService.sendMail.mockRejectedValue(rawNonErrorObject);

    await expect(
      provider.sendEmail(
        SENSITIVE_RECIPIENT,
        SENSITIVE_SUBJECT,
        SENSITIVE_HTML_BODY,
      ),
    ).rejects.toBe(rawNonErrorObject);

    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith(SMTP_SEND_FAILURE_LOG);
    expect(errorSpy.mock.calls[0]).toHaveLength(1);
    assertLogsExcludeSensitivePayloads(['Bearer']);
  });
});
