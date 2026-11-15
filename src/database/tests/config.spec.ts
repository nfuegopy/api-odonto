import {
  ALLOWED_LOCAL_DATABASES,
  ALLOWED_LOCAL_HOST,
  ALLOWED_LOCAL_PORT,
  assertLocalDatabaseTarget,
  type LocalDatabaseTargetInput,
} from '../assert-local-target';
import * as DataSourceModule from '../data-source';
import {
  buildLocalDataSourceOptions,
  createLocalDataSource,
  createUtcGuardedQueryRunner,
  ensureQueryRunnerUtcSession,
  EXPECTED_UTC_TIME_ZONE,
  FORCED_MYSQL_OPTIONS,
  type InjectedQueryRunnerLike,
  type LocalDataSourceConfigInput,
  redactDataSourceOptions,
  SELECT_UTC_SESSION_SQL,
  SET_UTC_SESSION_SQL,
  validateExplicitClassList,
  withVerifiedUtcQueryRunner,
} from '../data-source';

class StubUsuarioEntity {}
class StubClinicaEntity {}
class StubBaselineMigration01 {}

const SECRET_PASSWORD = 'ClaveUltraSecretaOdonto#2026!';

function createValidConfig(
  overrides: Partial<LocalDataSourceConfigInput> = {},
): LocalDataSourceConfigInput {
  return {
    mode: 'test',
    host: ALLOWED_LOCAL_HOST,
    port: ALLOWED_LOCAL_PORT,
    database: 'odontologia_api_test',
    username: 'odonto_local_runner',
    password: SECRET_PASSWORD,
    entities: [StubUsuarioEntity, StubClinicaEntity],
    migrations: [StubBaselineMigration01],
    ...overrides,
  };
}

describe('OD-006-G01 — Configuración local fail-closed y helper UTC sin conexión', () => {
  it('no exporta una instancia DataSource auto-inicializada y congela ALLOWED_LOCAL_DATABASES en runtime', () => {
    const exportedValues = Object.values(DataSourceModule);
    for (const val of exportedValues) {
      expect(val?.constructor?.name).not.toBe('DataSource');
    }
    expect(ALLOWED_LOCAL_HOST).toBe('127.0.0.1');
    expect(ALLOWED_LOCAL_PORT).toBe(3306);
    expect(Object.isFrozen(ALLOWED_LOCAL_DATABASES)).toBe(true);
    expect(ALLOWED_LOCAL_DATABASES).toEqual([
      'odontologia_api_dev',
      'odontologia_api_test',
    ]);
    expect(() => {
      (ALLOWED_LOCAL_DATABASES as unknown as string[]).push('otra_bd');
    }).toThrow(TypeError);
  });

  it('bloquea createLocalDataSource con stubs mientras no exista el registro real revisado de baseline', () => {
    expect(() => createLocalDataSource(createValidConfig())).toThrow(
      /Creación de DataSource bloqueada \(fail-closed\)/i,
    );

    const bypassAttempt = {
      ...createValidConfig({
        requiredEntityNames: ['StubUsuarioEntity', 'StubClinicaEntity'],
        requiredMigrationNames: ['StubBaselineMigration01'],
      }),
      allowIncompleteManifest: true,
      unlockBaselineRegistry: true,
      forceCreateDataSource: true,
    } as unknown as LocalDataSourceConfigInput;

    expect(() => createLocalDataSource(bypassAttempt)).toThrow(
      /Creación de DataSource bloqueada \(fail-closed\)/i,
    );
  });

  it('fuerza opciones seguras, impide sobreescritura por input y congela los arreglos entities/migrations/subscribers', () => {
    const originalEntities = [StubUsuarioEntity, StubClinicaEntity];
    const originalMigrations = [StubBaselineMigration01];

    const maliciousInput = {
      ...createValidConfig({
        mode: 'dev',
        database: 'odontologia_api_dev',
        entities: originalEntities,
        migrations: originalMigrations,
      }),
      type: 'mariadb',
      synchronize: true,
      migrationsRun: true,
      dropSchema: true,
      charset: 'latin1',
      timezone: 'local',
      multipleStatements: true,
      legacySpatialSupport: true,
    } as unknown as LocalDataSourceConfigInput;

    const options = buildLocalDataSourceOptions(maliciousInput);

    expect(Object.isFrozen(options)).toBe(true);
    expect(Object.isFrozen(options.entities)).toBe(true);
    expect(Object.isFrozen(options.migrations)).toBe(true);
    expect(Object.isFrozen(options.subscribers)).toBe(true);
    expect(options.type).toBe(FORCED_MYSQL_OPTIONS.type);
    expect(options.synchronize).toBe(false);
    expect(options.migrationsRun).toBe(false);
    expect(options.dropSchema).toBe(false);
    expect(options.charset).toBe('utf8mb4');
    expect(options.timezone).toBe('Z');
    expect(options.multipleStatements).toBe(false);
    expect(options.legacySpatialSupport).toBe(false);

    class InjectedAfterBuildEntity {}
    originalEntities.push(InjectedAfterBuildEntity);
    expect(options.entities).toEqual([StubUsuarioEntity, StubClinicaEntity]);

    expect(() => {
      (options.entities as unknown as unknown[]).push(InjectedAfterBuildEntity);
    }).toThrow(TypeError);
    expect(() => {
      (options.migrations as unknown as unknown[]).push(StubBaselineMigration01);
    }).toThrow(TypeError);
  });

  it('rechaza hosts, puertos, bases externas/IVA y combinación mode=test con base dev', () => {
    const invalidTargets: Array<Record<string, unknown>> = [
      { ...createValidConfig(), host: 'localhost' },
      { ...createValidConfig(), host: '0.0.0.0' },
      { ...createValidConfig(), host: '192.168.1.50' },
      { ...createValidConfig(), host: 'mysql.hostinger.example.test' },
      { ...createValidConfig(), host: ' 127.0.0.1 ' },
      { ...createValidConfig(), port: 3307 },
      { ...createValidConfig(), port: '3306' },
      { ...createValidConfig(), database: 'odontologia_api_dev', mode: 'test' },
      { ...createValidConfig(), database: 'odontologia_iva' },
      { ...createValidConfig(), database: 'sistema_fiscal_db' },
      { ...createValidConfig(), database: 'odontologia_prod' },
      { ...createValidConfig(), database: '' },
      { ...createValidConfig(), url: 'mysql://127.0.0.1:3306/odontologia_api_test' },
      { ...createValidConfig(), socketPath: '/var/run/mysqld/mysqld.sock' },
      { ...createValidConfig(), replication: { master: {}, slaves: [] } },
      { ...createValidConfig(), username: '   ' },
      { ...createValidConfig(), password: '' },
    ];

    for (const candidate of invalidTargets) {
      expect(() =>
        assertLocalDatabaseTarget(candidate as unknown as LocalDatabaseTargetInput),
      ).toThrow();
    }
  });

  it('exige listas explícitas de clases y rechaza globs, listas vacías, duplicados de referencia o nombre, AppModule, clases fiscales o manifiestos incompletos', () => {
    class AppModule {}
    class FacturaIvaEntity {}
    const DuplicateNamedA = { DuplicateEntity: class {} }.DuplicateEntity;
    const DuplicateNamedB = { DuplicateEntity: class {} }.DuplicateEntity;

    expect(() =>
      validateExplicitClassList(null, 'entities'),
    ).toThrow(/arreglo explícito/i);

    expect(() =>
      validateExplicitClassList([], 'entities'),
    ).toThrow(/vacía o incompleta/i);

    expect(() =>
      validateExplicitClassList(['src/**/*.entity.ts'], 'entities'),
    ).toThrow(/se prohíben globs/i);

    expect(() =>
      validateExplicitClassList([ { name: 'FakeEntity' } ], 'entities'),
    ).toThrow(/se prohíben globs, rutas string u objetos/i);

    expect(() =>
      validateExplicitClassList([StubUsuarioEntity, StubUsuarioEntity], 'entities'),
    ).toThrow(/Referencia de clase duplicada/i);

    expect(() =>
      validateExplicitClassList([DuplicateNamedA, DuplicateNamedB], 'entities'),
    ).toThrow(/Nombre de clase duplicado/i);

    expect(() =>
      validateExplicitClassList([AppModule], 'entities'),
    ).toThrow(/AppModule/i);

    expect(() =>
      validateExplicitClassList([FacturaIvaEntity], 'entities'),
    ).toThrow(/fiscales\/IVA/i);

    expect(() =>
      buildLocalDataSourceOptions(
        createValidConfig({
          entities: [StubUsuarioEntity],
          requiredEntityNames: ['StubUsuarioEntity', 'StubClinicaEntity'],
        }),
      ),
    ).toThrow(/Manifiesto de entities incompleto/i);
  });

  it('ejecuta SET SESSION time_zone="+00:00" y verifica @@session.time_zone antes de permitir SQL de negocio en QueryRunner mock', async () => {
    const executedQueries: string[] = [];
    const mockRunner: InjectedQueryRunnerLike = {
      isReleased: false,
      query: jest.fn(async (sql: string) => {
        executedQueries.push(sql);
        if (sql === SET_UTC_SESSION_SQL) {
          return [];
        }
        if (sql === SELECT_UTC_SESSION_SQL) {
          return [{ time_zone: EXPECTED_UTC_TIME_ZONE }];
        }
        if (sql === 'SELECT UTC_TIMESTAMP(6) AS now_utc') {
          return [{ now_utc: '2026-11-15 18:00:00.000000' }];
        }
        throw new Error(`SQL inesperado: ${sql}`);
      }),
    };

    const result = await withVerifiedUtcQueryRunner(
      mockRunner,
      async (guardedRunner) => {
        expect(guardedRunner.isUtcVerified).toBe(true);
        return guardedRunner.executeBusinessQuery<Array<{ now_utc: string }>>(
          'SELECT UTC_TIMESTAMP(6) AS now_utc',
        );
      },
    );

    expect(result).toEqual([{ now_utc: '2026-11-15 18:00:00.000000' }]);
    expect(executedQueries).toEqual([
      SET_UTC_SESSION_SQL,
      SELECT_UTC_SESSION_SQL,
      'SELECT UTC_TIMESTAMP(6) AS now_utc',
    ]);
  });

  it('bloquea SQL de negocio si no se verificó la sesión UTC o si la verificación devuelve otra zona o falla', async () => {
    const unverifiedRunner: InjectedQueryRunnerLike = {
      isReleased: false,
      query: jest.fn(async () => []),
    };

    const guarded = createUtcGuardedQueryRunner(unverifiedRunner);
    await expect(
      guarded.executeBusinessQuery('SELECT 1'),
    ).rejects.toThrow(/debe fijar y verificar SET SESSION/i);
    expect(unverifiedRunner.query).not.toHaveBeenCalled();

    const wrongZoneRunner: InjectedQueryRunnerLike = {
      isReleased: false,
      query: jest.fn(async (sql: string) => {
        if (sql === SET_UTC_SESSION_SQL) {
          return [];
        }
        if (sql === SELECT_UTC_SESSION_SQL) {
          return [{ time_zone: 'SYSTEM' }];
        }
        return [{ shouldNotRun: true }];
      }),
    };

    const businessCallback = jest.fn();
    await expect(
      withVerifiedUtcQueryRunner(wrongZoneRunner, businessCallback),
    ).rejects.toThrow(/Verificación UTC fallida/i);
    expect(businessCallback).not.toHaveBeenCalled();

    const failingSetRunner: InjectedQueryRunnerLike = {
      isReleased: false,
      query: jest.fn(async () => {
        throw new Error(`Fallo de driver con password=${SECRET_PASSWORD}`);
      }),
    };

    await expect(
      ensureQueryRunnerUtcSession(failingSetRunner, [SECRET_PASSWORD]),
    ).rejects.toThrow(/\[REDACTED\]/);
  });

  it('nunca expone passwords en errores de validación, errores del helper ni opciones redactadas', async () => {
    const consoleSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    const consoleErrorSpy = jest
      .spyOn(console, 'error')
      .mockImplementation(() => {});

    try {
      const options = buildLocalDataSourceOptions(createValidConfig());
      const redacted = redactDataSourceOptions(options);

      expect(JSON.stringify(redacted)).not.toContain(SECRET_PASSWORD);
      expect(redacted.password).toBe('[REDACTED]');

      try {
        assertLocalDatabaseTarget({
          ...createValidConfig(),
          database: `db-invalida-${SECRET_PASSWORD}`,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        expect(message).not.toContain(SECRET_PASSWORD);
        expect(message).toContain('[REDACTED]');
      }

      expect(consoleSpy).not.toHaveBeenCalled();
      expect(consoleErrorSpy).not.toHaveBeenCalled();
    } finally {
      consoleSpy.mockRestore();
      consoleErrorSpy.mockRestore();
    }
  });
});
