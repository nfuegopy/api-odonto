import { Injectable, Logger } from '@nestjs/common';
import { IEmailProvider } from '../interfaces/email-provider.interface';
import { MailerService } from '@nestjs-modules/mailer';

export const SMTP_SEND_SUCCESS_LOG = '[SMTP] Correo enviado exitosamente.';
export const SMTP_SEND_FAILURE_LOG = '[SMTP] Error al enviar correo.';

@Injectable()
export class SmtpEmailProvider implements IEmailProvider {
  private readonly logger = new Logger(SmtpEmailProvider.name);

  constructor(private readonly mailerService: MailerService) {}

  async sendEmail(
    to: string,
    subject: string,
    htmlBody: string,
    textBody?: string,
  ): Promise<void> {
    try {
      await this.mailerService.sendMail({
        to: to,
        subject: subject,
        html: htmlBody,
        ...(textBody === undefined ? {} : { text: textBody }),
      });

      this.logger.log(SMTP_SEND_SUCCESS_LOG);
    } catch (error) {
      this.logger.error(SMTP_SEND_FAILURE_LOG);
      throw error;
    }
  }
}
