import { bootstrapConnectionConfig } from './bootstrap-platform-admin';
import {
  bootstrapMailConfig,
  localMailConfig,
} from './create-pending-account';

describe('Bootstrap QA — conexión segura MariaDB/SMTP remoto', () => {
  describe('bootstrapConnectionConfig (TLS, UTC, pool)', () => {
    it('mantiene laboratorio local sin TLS obligatorio', () => {
      const cfg = bootstrapConnectionConfig(
        {
          BOOTSTRAP_DB_HOST: '127.0.0.1',
          BOOTSTRAP_DB_USER: 'lab_user',
          BOOTSTRAP_DB_PASSWORD: 'lab_password',
        },
        'odontologia_api_test',
      );

      expect(cfg.host).toBe('127.0.0.1');
      expect(cfg.port).toBe(3306);
      expect(cfg.database).toBe('odontologia_api_test');
      expect(cfg.ssl).toBeUndefined();
      expect(cfg.extra).toMatchObject({
        connectionLimit: 1,
        idleTimeout: 10_000,
        enableKeepAlive: true,
      });
    });

    it('rechaza host remoto si BOOTSTRAP_DB_SSL/DB_SSL no es true (fail-closed)', () => {
      expect(() =>
        bootstrapConnectionConfig(
          {
            BOOTSTRAP_DB_HOST: 'srv2082.hstgr.io',
            BOOTSTRAP_DB_USER: 'u_qa',
            BOOTSTRAP_DB_PASSWORD: 'secret',
          },
          'u548533417_odonto_qa',
        ),
      ).toThrow(/DB_SSL=true es obligatorio/i);

      expect(() =>
        bootstrapConnectionConfig(
          {
            BOOTSTRAP_DB_HOST: 'srv2082.hstgr.io',
            BOOTSTRAP_DB_USER: 'u_qa',
            BOOTSTRAP_DB_PASSWORD: 'secret',
            BOOTSTRAP_DB_SSL: 'false',
          },
          'u548533417_odonto_qa',
        ),
      ).toThrow(/no está permitido/i);
    });

    it('activa TLS verificado (rejectUnauthorized:true, min TLS 1.2) y pool=1 para Hostinger QA', () => {
      const cfg = bootstrapConnectionConfig(
        {
          BOOTSTRAP_DB_HOST: 'srv2082.hstgr.io',
          BOOTSTRAP_DB_PORT: '3306',
          BOOTSTRAP_DB_USER: 'u_qa',
          BOOTSTRAP_DB_PASSWORD: 'secret',
          BOOTSTRAP_DB_SSL: 'true',
        },
        'u548533417_odonto_qa',
      );

      expect(cfg.ssl).toEqual({
        rejectUnauthorized: true,
        minVersion: 'TLSv1.2',
        servername: 'srv2082.hstgr.io',
      });
      expect(cfg.extra).toMatchObject({
        connectionLimit: 1,
        maxIdle: 1,
        idleTimeout: 10_000,
        connectTimeout: 10_000,
      });
    });

    it('acepta DB_SSL=true como respaldo si BOOTSTRAP_DB_SSL no está definido', () => {
      const cfg = bootstrapConnectionConfig(
        {
          BOOTSTRAP_DB_HOST: 'srv2082.hstgr.io',
          BOOTSTRAP_DB_USER: 'u_qa',
          BOOTSTRAP_DB_PASSWORD: 'secret',
          DB_SSL: 'true',
        },
        'u548533417_odonto_qa',
      );

      expect(cfg.ssl?.rejectUnauthorized).toBe(true);
    });

    it('sigue rechazando el usuario root y credenciales faltantes', () => {
      expect(() =>
        bootstrapConnectionConfig(
          {
            BOOTSTRAP_DB_HOST: 'srv2082.hstgr.io',
            BOOTSTRAP_DB_USER: 'root',
            BOOTSTRAP_DB_PASSWORD: 'secret',
            BOOTSTRAP_DB_SSL: 'true',
          },
          'u548533417_odonto_qa',
        ),
      ).toThrow(/root/i);

      expect(() =>
        bootstrapConnectionConfig({}, 'u548533417_odonto_qa'),
      ).toThrow(/BOOTSTRAP_DB_USER/i);
    });
  });

  describe('bootstrapMailConfig (SMTP local vs remoto TLS)', () => {
    it('mantiene comportamiento loopback para Mailpit local', () => {
      expect(localMailConfig({})).toEqual({
        host: '127.0.0.1',
        port: 1125,
        from: 'no-reply@odontologia.invalid',
      });

      expect(bootstrapMailConfig({})).toEqual({
        host: '127.0.0.1',
        port: 1125,
        from: 'no-reply@odontologia.invalid',
        isRemote: false,
        secure: false,
        requireTLS: false,
      });
    });

    it('exige FROM, USER y PASS para SMTP remoto (fail-closed)', () => {
      expect(() =>
        bootstrapMailConfig({ BOOTSTRAP_MAIL_HOST: 'smtp.hostinger.com' }),
      ).toThrow(/BOOTSTRAP_MAIL_FROM/i);

      expect(() =>
        bootstrapMailConfig({
          BOOTSTRAP_MAIL_HOST: 'smtp.hostinger.com',
          BOOTSTRAP_MAIL_FROM: 'no-reply@acbldeveloper.com',
        }),
      ).toThrow(/BOOTSTRAP_MAIL_USER/i);
    });

    it('configura TLS implícito (secure:true) por defecto en puerto 465', () => {
      const mail = bootstrapMailConfig({
        BOOTSTRAP_MAIL_HOST: 'smtp.hostinger.com',
        BOOTSTRAP_MAIL_FROM: 'no-reply@acbldeveloper.com',
        BOOTSTRAP_MAIL_USER: 'no-reply@acbldeveloper.com',
        BOOTSTRAP_MAIL_PASS: 'smtp-secret',
      });

      expect(mail).toEqual({
        host: 'smtp.hostinger.com',
        port: 465,
        from: 'no-reply@acbldeveloper.com',
        isRemote: true,
        secure: true,
        requireTLS: false,
        auth: {
          user: 'no-reply@acbldeveloper.com',
          pass: 'smtp-secret',
        },
      });
    });

    it('exige STARTTLS (requireTLS:true) en puerto 587 cuando secure es false', () => {
      const mail = bootstrapMailConfig({
        BOOTSTRAP_MAIL_HOST: 'smtp.hostinger.com',
        BOOTSTRAP_MAIL_PORT: '587',
        BOOTSTRAP_MAIL_FROM: 'no-reply@acbldeveloper.com',
        BOOTSTRAP_MAIL_USER: 'no-reply@acbldeveloper.com',
        BOOTSTRAP_MAIL_PASS: 'smtp-secret',
      });

      expect(mail.secure).toBe(false);
      expect(mail.requireTLS).toBe(true);
      expect(mail.port).toBe(587);
    });

    it('rechaza valores inválidos en BOOTSTRAP_MAIL_SECURE y BOOTSTRAP_MAIL_PORT', () => {
      expect(() =>
        bootstrapMailConfig({
          BOOTSTRAP_MAIL_HOST: 'smtp.hostinger.com',
          BOOTSTRAP_MAIL_PORT: '99999',
          BOOTSTRAP_MAIL_FROM: 'a@b.com',
          BOOTSTRAP_MAIL_USER: 'a@b.com',
          BOOTSTRAP_MAIL_PASS: 'secret',
        }),
      ).toThrow(/BOOTSTRAP_MAIL_PORT/i);

      expect(() =>
        bootstrapMailConfig({
          BOOTSTRAP_MAIL_HOST: 'smtp.hostinger.com',
          BOOTSTRAP_MAIL_SECURE: 'maybe',
          BOOTSTRAP_MAIL_FROM: 'a@b.com',
          BOOTSTRAP_MAIL_USER: 'a@b.com',
          BOOTSTRAP_MAIL_PASS: 'secret',
        }),
      ).toThrow(/BOOTSTRAP_MAIL_SECURE/i);
    });
  });
});
