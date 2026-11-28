import { getMetadataArgsStorage, type QueryRunner } from 'typeorm';
import {
  BASELINE_REGISTRY_STATUS,
  getExecutableBaselineRegistry,
} from '../baseline.registry';
import {
  ACCOUNT_DOWN_SQL,
  ACCOUNT_UP_SQL,
  AccountAndGeographicKeys1800000000002,
  USUARIOS_EMPTY_PREFLIGHT_SQL,
} from '../migrations/1800000000002-AccountAndGeographicKeys';
import {
  ACCOUNT_STATUSES,
  Usuario,
} from '../../gestion/usuarios/entities/usuario.entity';

function createRunner(preflightResult: unknown): {
  runner: QueryRunner;
  queries: string[];
} {
  const queries: string[] = [];
  const runner = {
    query: jest.fn(async (sql: string) => {
      queries.push(sql);
      return sql === USUARIOS_EMPTY_PREFLIGHT_SQL ? preflightResult : sql.startsWith('SELECT COUNT') ? [{ row_count: 0 }] : undefined;
    }),
  } as unknown as QueryRunner;
  return { runner, queries };
}

const EMPTY = [{ total: '0' }];

describe('OD-006-G03a — bloque cuenta de migración 02', () => {
  it('nombre exacto, estado parcial explícito y registro ejecutable aún INCOMPLETE', () => {
    expect(new AccountAndGeographicKeys1800000000002().name).toBe(
      'AccountAndGeographicKeys1800000000002',
    );
    expect(AccountAndGeographicKeys1800000000002.SECTION_STATUS).toBe(
      'ACCOUNT_AND_GEOGRAPHY_COMPOSED',
    );
    expect(BASELINE_REGISTRY_STATUS).toBe('INCOMPLETE');
    expect(() => getExecutableBaselineRegistry()).toThrow(/status=INCOMPLETE/i);
  });

  it('up: preflight primero y luego nulabilidad → defaults → columnas → índice → CHECKs', async () => {
    const { runner, queries } = createRunner(EMPTY);
    await new AccountAndGeographicKeys1800000000002().up(runner);

    expect(queries[0]).toBe(USUARIOS_EMPTY_PREFLIGHT_SQL);
    expect(queries.filter(q => q.startsWith('ALTER TABLE `usuarios`'))).toEqual([...ACCOUNT_UP_SQL]);
    const [nullability, defaults, columns, index, checks] = ACCOUNT_UP_SQL;

    expect(nullability).toBe(
      'ALTER TABLE `usuarios` MODIFY COLUMN `rol_id` int unsigned NULL',
    );
    expect(defaults).toBe(
      'ALTER TABLE `usuarios` ALTER COLUMN `activo` SET DEFAULT 0',
    );
    expect(columns).toContain(
      '`email_normalized` varchar(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL',
    );
    expect(columns).toContain(
      "`account_status` varchar(20) NOT NULL DEFAULT 'pending_email'",
    );
    expect(columns).toContain('`email_verified_at` datetime(6) NULL');
    expect(columns).toContain('`email_version` int unsigned NOT NULL DEFAULT 1');
    expect(columns).toContain('`authz_version` int unsigned NOT NULL DEFAULT 1');
    expect(index).toBe(
      'ALTER TABLE `usuarios` ADD UNIQUE KEY `uq_usuarios_email_normalized` (`email_normalized`)',
    );

    expect(checks).toContain(
      "CHECK (`account_status` IN ('pending_email','active','suspended','disabled'))",
    );
    expect(checks).toContain(
      "CHECK (`activo` IN (0,1) AND `activo` = (`account_status` = 'active'))",
    );
    expect(checks).toContain(
      "CHECK ((`account_status` = 'active' AND `email_verified_at` IS NOT NULL) OR (`account_status` = 'pending_email' AND `email_verified_at` IS NULL) OR (`account_status` IN ('suspended','disabled')))",
    );
    expect(checks).toContain(
      'CHECK (`email_version` >= 1 AND `authz_version` >= 1)',
    );
    expect(checks).toContain(
      'CHECK (CHAR_LENGTH(`email_normalized`) > 0 AND `email_normalized` = LOWER(TRIM(`email_normalized`)))',
    );
  });

  it('CHECKs sin NOW/UTC_TIMESTAMP/subqueries ni columnas FK; sin datos, backfill ni geografía', () => {
    const all = ACCOUNT_UP_SQL.join('\n');
    const checks = ACCOUNT_UP_SQL[4];

    expect(checks).not.toMatch(/NOW\(|CURRENT_TIMESTAMP|UTC_TIMESTAMP|SELECT/i);
    expect(checks).not.toMatch(/rol_id|persona_id/);
    expect(all).not.toMatch(
      /\bINSERT\b|\bUPDATE\b|\bDELETE\b|\bTRUNCATE\b|DROP TABLE|FOREIGN_KEY_CHECKS/i,
    );
    expect(all).not.toMatch(
      /codigo_aplicacion|codigo_oficial|paises|departamentos|ciudades|token_hash|active_slot/i,
    );
    // Ningún default habilitante.
    expect(all).not.toMatch(/DEFAULT 'active'|SET DEFAULT 1/);
  });

  it.each([
    ['filas existentes', [{ total: '3' }]],
    ['número existente', [{ total: 1 }]],
    ['resultado vacío', []],
    ['forma inesperada', [{ count: 0 }]],
    ['indefinido', undefined],
  ])('up aborta sin DDL ante %s', async (_c, result) => {
    const { runner, queries } = createRunner(result);
    await expect(
      new AccountAndGeographicKeys1800000000002().up(runner),
    ).rejects.toThrow(/abortada antes de DDL/);
    expect(queries).toEqual([USUARIOS_EMPTY_PREFLIGHT_SQL]);
  });

  it('down: preflight y orden inverso exacto CHECKs → índice → columnas → defaults → nulabilidad', async () => {
    const { runner, queries } = createRunner([{ total: 0 }]);
    await new AccountAndGeographicKeys1800000000002().down(runner);

    expect(queries[0]).toBe(USUARIOS_EMPTY_PREFLIGHT_SQL);
    expect(queries.filter(q => q.startsWith('ALTER TABLE `usuarios`'))).toEqual([...ACCOUNT_DOWN_SQL]);
    const [checks, index, columns, defaults, nullability] = ACCOUNT_DOWN_SQL;
    for (const name of [
      'chk_usuarios_email_normalized',
      'chk_usuarios_versiones',
      'chk_usuarios_verificacion_estado',
      'chk_usuarios_activo_proyeccion',
      'chk_usuarios_account_status',
    ]) {
      expect(checks).toContain(`DROP CHECK \`${name}\``);
    }
    expect(index).toBe(
      'ALTER TABLE `usuarios` DROP INDEX `uq_usuarios_email_normalized`',
    );
    for (const col of [
      'authz_version',
      'email_version',
      'email_verified_at',
      'account_status',
      'email_normalized',
    ]) {
      expect(columns).toContain(`DROP COLUMN \`${col}\``);
    }
    expect(defaults).toBe(
      'ALTER TABLE `usuarios` ALTER COLUMN `activo` SET DEFAULT 1',
    );
    expect(nullability).toBe(
      'ALTER TABLE `usuarios` MODIFY COLUMN `rol_id` int unsigned NOT NULL',
    );
  });

  it('down aborta sin DDL si usuarios tiene filas', async () => {
    const { runner, queries } = createRunner([{ total: '2' }]);
    await expect(
      new AccountAndGeographicKeys1800000000002().down(runner),
    ).rejects.toThrow(/abortada antes de DDL/);
    expect(queries).toEqual([USUARIOS_EMPTY_PREFLIGHT_SQL]);
  });
});

describe('OD-006-G03a — metadata de entidad Usuario (sin conexión)', () => {
  const storage = getMetadataArgsStorage();
  const column = (prop: string) => {
    const found = storage.columns.find(
      (c) => c.target === Usuario && c.propertyName === prop,
    );
    if (!found) throw new Error(`columna ${prop} ausente`);
    return found.options;
  };

  it('estados permitidos exactos', () => {
    expect([...ACCOUNT_STATUSES]).toEqual([
      'pending_email',
      'active',
      'suspended',
      'disabled',
    ]);
  });

  it('columnas de cuenta coherentes con el DDL de 02', () => {
    expect(column('account_status')).toMatchObject({
      type: 'varchar',
      length: 20,
      nullable: false,
      default: 'pending_email',
    });
    expect(column('email_normalized')).toMatchObject({
      type: 'varchar',
      length: 255,
      nullable: false,
      charset: 'ascii',
      collation: 'ascii_bin',
    });
    expect(column('email_verified_at')).toMatchObject({
      type: 'datetime',
      precision: 6,
      nullable: true,
    });
    for (const prop of ['email_version', 'authz_version']) {
      expect(column(prop)).toMatchObject({
        type: 'int',
        unsigned: true,
        nullable: false,
        default: 1,
      });
    }
    expect(column('activo')).toMatchObject({ type: 'boolean', default: false });
    expect(column('rol_id')).toMatchObject({
      type: 'int',
      unsigned: true,
      nullable: true,
    });
    expect(column('persona_id')).toMatchObject({ type: 'int', unsigned: true });
    expect(column('persona_id').nullable).not.toBe(true);
    expect(column('password')).toMatchObject({ nullable: false });
  });

  it('índice UNIQUE con el mismo nombre que el DDL', () => {
    const index = storage.indices.find(
      (i) => i.target === Usuario && i.name === 'uq_usuarios_email_normalized',
    );
    expect(index).toBeDefined();
    expect(index?.unique).toBe(true);
    expect(index?.columns).toEqual(['email_normalized']);
  });

  it('relación rol global nullable, persona obligatoria y hashing de password conservado', () => {
    const rel = (prop: string) =>
      storage.relations.find(
        (r) => r.target === Usuario && r.propertyName === prop,
      );
    expect(rel('rol')?.options.nullable).toBe(true);
    expect(rel('persona')?.options.nullable).not.toBe(true);
    expect(
      storage.entityListeners.some(
        (l) =>
          l.target === Usuario &&
          l.propertyName === 'hashPassword' &&
          l.type === 'before-insert',
      ),
    ).toBe(true);
  });
});
