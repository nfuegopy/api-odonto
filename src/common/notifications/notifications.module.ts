/* eslint-disable prettier/prettier */
import { Module, Global } from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { SmtpEmailProvider } from './providers/smtp-email.provider';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MailerModule } from '@nestjs-modules/mailer';
import { HandlebarsAdapter } from '@nestjs-modules/mailer/dist/adapters/handlebars.adapter';
import { buildMailTransportOptions } from './mail-transport.options';

@Global()
@Module({
  imports: [
    ConfigModule,
    MailerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: async (config: ConfigService) => {
        return {
          // auth solo con MAIL_USER definido (ver buildMailTransportOptions).
          transport: buildMailTransportOptions(config),
          defaults: {
            from: config.get<string>('MAIL_FROM'),
          },
          // Opcional: Configuración de plantillas si deseas usar .hbs en el futuro
          template: {
            dir: process.cwd() + '/templates/',
            adapter: new HandlebarsAdapter(),
            options: {
              strict: true,
            },
          },
        };
      },
    }),
  ],
  providers: [NotificationsService, SmtpEmailProvider],
  exports: [NotificationsService],
})
export class NotificationsModule {}
