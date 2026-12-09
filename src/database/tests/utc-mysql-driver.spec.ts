import { EventEmitter } from 'events';
import * as mysql2 from 'mysql2';
import { SET_UTC_SESSION_SQL } from '../data-source';
import {
  attachUtcSessionToPool,
  createUtcMysqlDriver,
  type MysqlDriverModuleLike,
  type UtcSessionConnectionLike,
} from '../utc-mysql-driver';
import { buildRuntimeTypeOrmOptions } from '../runtime-typeorm.options';

/** Conexión simulada que registra comandos en orden y permite fallar el SET. */
class FakeConnection implements UtcSessionConnectionLike {
  readonly commands: string[] = [];
  destroyed = false;
  constructor(private readonly failSql?: string) {}
  query(sql: string, callback: (error: unknown) => void): void {
    this.commands.push(sql);
    callback(sql === this.failSql ? new Error('simulated failure') : null);
  }
  destroy(): void {
    this.destroyed = true;
  }
}

/** Reproduce el contrato de mysql2: emite 'connection' antes de entregar la conexión. */
class FakePool extends EventEmitter {
  getConnection(conn: FakeConnection, cb: (c: FakeConnection) => void): void {
    this.emit('connection', conn);
    cb(conn);
  }
}

describe('F1 — sesión MySQL en UTC por conexión del pool', () => {
  it('usa exactamente el SQL de sesión UTC aprobado en data-source.ts', () => {
    expect(SET_UTC_SESSION_SQL).toBe("SET SESSION time_zone = '+00:00'");
  });

  it('cada conexión nueva ejecuta el SET UTC como primer comando, antes de cualquier consulta de negocio', () => {
    const pool = attachUtcSessionToPool(new FakePool());
    const a = new FakeConnection();
    const b = new FakeConnection();

    pool.getConnection(a, (c) => c.query('SELECT 1', () => undefined));
    pool.getConnection(b, (c) => c.query('SELECT 2', () => undefined));

    expect(a.commands).toEqual([SET_UTC_SESSION_SQL, 'SELECT 1']);
    expect(b.commands).toEqual([SET_UTC_SESSION_SQL, 'SELECT 2']);
    expect(a.destroyed || b.destroyed).toBe(false);
  });

  it('una conexión reutilizada no repite el SET (la sesión se conserva) y no recibe listeners duplicados', () => {
    const pool = attachUtcSessionToPool(new FakePool());
    const a = new FakeConnection();
    pool.getConnection(a, () => undefined);
    // Reutilización: mysql2 entrega la conexión libre sin volver a emitir 'connection'.
    a.query('SELECT 3', () => undefined);

    expect(a.commands).toEqual([SET_UTC_SESSION_SQL, 'SELECT 3']);
    expect(pool.listenerCount('connection')).toBe(1);
  });

  it('fail-closed: si el SET falla, la conexión se destruye', () => {
    const pool = attachUtcSessionToPool(new FakePool());
    const broken = new FakeConnection(SET_UTC_SESSION_SQL);
    pool.getConnection(broken, () => undefined);

    expect(broken.destroyed).toBe(true);
  });

  it('createUtcMysqlDriver adjunta el listener al crear el pool, sin conexiones previas, y conserva el resto del módulo', () => {
    const created: unknown[] = [];
    const fakePool = new FakePool();
    const base: MysqlDriverModuleLike = {
      createPool(config: unknown) {
        created.push(config);
        return fakePool;
      },
      escape: (v: unknown) => `'${String(v)}'`,
    };

    const driver = createUtcMysqlDriver(base);
    expect(fakePool.listenerCount('connection')).toBe(0);

    const pool = driver.createPool({ host: 'example.invalid' });
    expect(pool).toBe(fakePool);
    expect(created).toEqual([{ host: 'example.invalid' }]);
    expect(fakePool.listenerCount('connection')).toBe(1);
    expect(driver.escape).toBe(base.escape);
  });

  it('con el mysql2 real: el pool nace con el listener y sin abrir conexiones', async () => {
    const driver = createUtcMysqlDriver();
    expect(driver.createPoolCluster).toBe(mysql2.createPoolCluster);

    const pool = driver.createPool({
      host: '127.0.0.1',
      port: 1,
      user: 'nobody',
      connectionLimit: 1,
    }) as unknown as mysql2.Pool;
    try {
      expect(pool.listenerCount('connection')).toBe(1);
    } finally {
      await new Promise<void>((resolve) => pool.end(() => resolve()));
    }
  });

  it('buildRuntimeTypeOrmOptions conserva la configuración runtime y agrega el driver UTC', () => {
    const options = buildRuntimeTypeOrmOptions({
      DB_HOST: '127.0.0.1',
      DB_USERNAME: 'u',
      DB_PASSWORD: 'p',
      DB_DATABASE: 'odontologia_api_test',
    }) as Record<string, unknown>;

    expect(options).toMatchObject({
      type: 'mysql',
      connectorPackage: 'mysql2',
      host: '127.0.0.1',
      port: 3306,
      username: 'u',
      password: 'p',
      database: 'odontologia_api_test',
      charset: 'utf8mb4',
      timezone: 'Z',
      dateStrings: ['DATE'],
      autoLoadEntities: true,
      synchronize: false,
      migrationsRun: false,
    });
    expect(options).not.toHaveProperty('dropSchema', true);

    const driver = options.driver as MysqlDriverModuleLike;
    const pool = driver.createPool({
      host: '127.0.0.1',
      port: 1,
      connectionLimit: 1,
    }) as unknown as mysql2.Pool;
    try {
      expect(pool.listenerCount('connection')).toBe(1);
    } finally {
      pool.end(() => undefined);
    }
  });
});
