import {
  DEFAULT_CONNECT_TIMEOUT_MS,
  DEFAULT_KEEP_ALIVE_DELAY_MS,
  DEFAULT_POOL_IDLE_TIMEOUT_MS,
  DEFAULT_POOL_MAX,
  isLocalDatabaseHost,
  resolveMysqlPoolExtraOptions,
  resolveMysqlSslOption,
} from '../mysql-connection.options';
import { buildRuntimeTypeOrmOptions } from '../runtime-typeorm.options';

describe('Configuración segura MySQL/MariaDB (TLS, UTC y pool)', () => {
  describe('isLocalDatabaseHost', () => {
    it.each(['127.0.0.1', 'localhost', '::1', 'mysql', 'odonto-lab-mysql', ''])(
      'reconoce "%s" como host local permitido sin TLS',
      (host) => {
        expect(isLocalDatabaseHost(host)).toBe(true);
      },
    );

    it.each(['srv2082.hstgr.io', 'db.example.com', '203.0.113.10'])(
      'reconoce "%s" como host remoto',
      (host) => {
        expect(isLocalDatabaseHost(host)).toBe(false);
      },
    );
  });

  describe('resolveMysqlSslOption', () => {
    it('permite omitir DB_SSL en entorno local sin Docker y en odonto-lab', () => {
      expect(resolveMysqlSslOption({ DB_HOST: '127.0.0.1' })).toBeUndefined();
      expect(resolveMysqlSslOption({ DB_HOST: 'localhost', DB_SSL: 'false' })).toBeUndefined();
      expect(resolveMysqlSslOption({ DB_HOST: 'mysql' })).toBeUndefined();
    });

    it('rechaza host remoto si DB_SSL no está definido (fail-closed)', () => {
      expect(() =>
        resolveMysqlSslOption({ DB_HOST: 'srv2082.hstgr.io' }),
      ).toThrow(/DB_SSL=true es obligatorio/i);
    });

    it('rechaza host remoto si DB_SSL=false (fail-closed)', () => {
      expect(() =>
        resolveMysqlSslOption({ DB_HOST: 'srv2082.hstgr.io', DB_SSL: 'false' }),
      ).toThrow(/no está permitido/i);
    });

    it('activa TLS verificado con rejectUnauthorized:true y servername para DNS remoto', () => {
      const ssl = resolveMysqlSslOption({
        DB_HOST: 'srv2082.hstgr.io',
        DB_SSL: 'true',
      });
      expect(ssl).toEqual({
        rejectUnauthorized: true,
        minVersion: 'TLSv1.2',
        servername: 'srv2082.hstgr.io',
      });
    });

    it('permite TLS verificado también en local y omite servername cuando host es IP', () => {
      const ssl = resolveMysqlSslOption({
        DB_HOST: '127.0.0.1',
        DB_SSL: '1',
      });
      expect(ssl).toEqual({
        rejectUnauthorized: true,
        minVersion: 'TLSv1.2',
      });
    });

    it('rechaza valores inválidos para DB_SSL', () => {
      expect(() =>
        resolveMysqlSslOption({ DB_HOST: '127.0.0.1', DB_SSL: 'maybe' }),
      ).toThrow(/Valor inválido para DB_SSL/i);
    });
  });

  describe('resolveMysqlPoolExtraOptions', () => {
    it('aplica pool conservador (máx. 5) e idleTimeout de 10 s (< wait_timeout 20 s)', () => {
      expect(resolveMysqlPoolExtraOptions({})).toEqual({
        connectionLimit: DEFAULT_POOL_MAX,
        maxIdle: DEFAULT_POOL_MAX,
        idleTimeout: DEFAULT_POOL_IDLE_TIMEOUT_MS,
        connectTimeout: DEFAULT_CONNECT_TIMEOUT_MS,
        waitForConnections: true,
        queueLimit: 0,
        enableKeepAlive: true,
        keepAliveInitialDelay: DEFAULT_KEEP_ALIVE_DELAY_MS,
      });
      expect(DEFAULT_POOL_IDLE_TIMEOUT_MS).toBeLessThan(20_000);
    });

    it('permite sobrescribir límites dentro de rango y rechaza valores inválidos', () => {
      const custom = resolveMysqlPoolExtraOptions({
        DB_POOL_MAX: '3',
        DB_POOL_IDLE_TIMEOUT_MS: '8000',
        DB_CONNECT_TIMEOUT_MS: '5000',
      });
      expect(custom.connectionLimit).toBe(3);
      expect(custom.maxIdle).toBe(3);
      expect(custom.idleTimeout).toBe(8000);
      expect(custom.connectTimeout).toBe(5000);

      expect(() =>
        resolveMysqlPoolExtraOptions({ DB_POOL_MAX: '0' }),
      ).toThrow(/fuera de rango/i);
      expect(() =>
        resolveMysqlPoolExtraOptions({ DB_POOL_MAX: 'abc' }),
      ).toThrow(/entero/i);
    });

    it('permite defaultMax=1 para el CLI de migraciones', () => {
      expect(resolveMysqlPoolExtraOptions({}, 1).connectionLimit).toBe(1);
    });
  });

  describe('buildRuntimeTypeOrmOptions con host remoto', () => {
    it('integra TLS verificado, UTC, utf8mb4 y pool conservador sin credenciales hardcodeadas', () => {
      const opts = buildRuntimeTypeOrmOptions({
        DB_HOST: 'srv2082.hstgr.io',
        DB_PORT: '3306',
        DB_DATABASE: 'u548533417_odonto_qa',
        DB_SSL: 'true',
      }) as Record<string, unknown>;

      expect(opts.ssl).toEqual({
        rejectUnauthorized: true,
        minVersion: 'TLSv1.2',
        servername: 'srv2082.hstgr.io',
      });
      expect(opts.timezone).toBe('Z');
      expect(opts.charset).toBe('utf8mb4');
      expect(opts.extra).toMatchObject({
        connectionLimit: 5,
        idleTimeout: 10_000,
        enableKeepAlive: true,
      });
      expect(opts.synchronize).toBe(false);
      expect(opts.migrationsRun).toBe(false);
    });
  });
});
