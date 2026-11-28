import {
  DefaultNamingStrategy,
  getMetadataArgsStorage,
  type QueryRunner,
} from 'typeorm';
import {
  PASSWORD_RESET_TOKEN_DIGEST_PREFIX,
  PASSWORD_RESET_TOKEN_HASH_BYTES,
  PasswordResetToken,
} from '../../auth/entities/password-reset-token.entity';
import {
  REFRESH_TOKEN_DIGEST_PREFIX,
  REFRESH_TOKEN_HASH_BYTES,
  RefreshToken,
} from '../../auth/entities/refresh-token.entity';
import {
  BASELINE_REGISTRY_STATUS,
  getExecutableBaselineRegistry,
} from '../baseline.registry';
import { HashedAuthTokens1800000000008 } from '../migrations/1800000000008-HashedAuthTokens';

function createAuthTokenMockRunner(
  counts: Partial<Record<'refresh_tokens' | 'password_reset_tokens', number>> = {},
): {
  runner: QueryRunner;
  queries: string[];
} {
  const queries: string[] = [];
  const runner = {
    query: jest.fn(async (sql: string) => {
      queries.push(sql);
      if (sql === 'SELECT COUNT(*) AS row_count FROM `refresh_tokens`') {
        return [{ row_count: counts.refresh_tokens ?? 0 }];
      }
      if (sql === 'SELECT COUNT(*) AS row_count FROM `password_reset_tokens`') {
        return [{ row_count: counts.password_reset_tokens ?? 0 }];
      }
      return undefined;
    }),
  } as unknown as QueryRunner;

  return { runner, queries };
}

describe('OD-006-L2-A2/A3 — Entidades RefreshToken/PasswordResetToken alineadas sin UNIQUE redundante y migración 08', () => {
  it('elimina token plaintext y unique:true implícito, y alinea nombres exactos de @Unique, @JoinColumn FK, acciones RESTRICT y @Check con el DDL de 08', async () => {
    const storage = getMetadataArgsStorage();
    const naming = new DefaultNamingStrategy();

    expect(REFRESH_TOKEN_HASH_BYTES).toBe(32);
    expect(PASSWORD_RESET_TOKEN_HASH_BYTES).toBe(32);
    expect(REFRESH_TOKEN_DIGEST_PREFIX).toBe('odonto:refresh:');
    expect(PASSWORD_RESET_TOKEN_DIGEST_PREFIX).toBe('odonto:reset:');

    const migration = new HashedAuthTokens1800000000008();
    const { runner, queries } = createAuthTokenMockRunner();
    await migration.up(runner);
    const upDdl = queries.slice(2).join('\n');

    const expectedConfigs = [
      {
        EntityClass: RefreshToken,
        tableName: 'refresh_tokens',
        flagProperty: 'revocado',
        uniqueName: 'uq_refresh_tokens_token_hash',
        fkName: 'fk_refresh_tokens_usuario_id',
        boolCheckName: 'chk_refresh_tokens_revocado_bool',
        expCheckName: 'chk_refresh_tokens_expira_after_created',
      },
      {
        EntityClass: PasswordResetToken,
        tableName: 'password_reset_tokens',
        flagProperty: 'usado',
        uniqueName: 'uq_password_reset_tokens_token_hash',
        fkName: 'fk_password_reset_tokens_usuario_id',
        boolCheckName: 'chk_password_reset_tokens_usado_bool',
        expCheckName: 'chk_password_reset_tokens_expira_after_created',
      },
    ] as const;

    for (const cfg of expectedConfigs) {
      const columns = storage.columns.filter(
        (c) => c.target === cfg.EntityClass,
      );
      const propertyNames = columns.map((c) => c.propertyName);

      expect(propertyNames).not.toContain('token');
      expect(propertyNames).toEqual([
        'id',
        'usuario_id',
        'token_hash',
        'expira_en',
        cfg.flagProperty,
        'created_at',
      ]);

      // Cero unique:true implícitos en @Column
      const implicitUniqueCols = columns.filter(
        (c) => c.options.unique === true,
      );
      expect(implicitUniqueCols).toHaveLength(0);

      const hashCol = columns.find((c) => c.propertyName === 'token_hash');
      expect(hashCol?.options).toMatchObject({
        name: 'token_hash',
        type: 'binary',
        length: 32,
        nullable: false,
      });

      const userCol = columns.find((c) => c.propertyName === 'usuario_id');
      expect(userCol?.options).toMatchObject({
        type: 'int',
        unsigned: true,
        nullable: false,
      });

      // Exactamente un @Unique nombrado y coincidente con migración 08
      const uniques = storage.uniques.filter(
        (u) => u.target === cfg.EntityClass,
      );
      expect(uniques).toHaveLength(1);
      const resolvedUniqueName =
        uniques[0].name ??
        naming.uniqueConstraintName(
          cfg.tableName,
          (uniques[0].columns as string[]) ?? [],
        );
      expect(resolvedUniqueName).toBe(cfg.uniqueName);
      expect(uniques[0].columns).toEqual(['token_hash']);
      expect(upDdl).toContain(
        `ADD UNIQUE KEY \`${resolvedUniqueName}\` (\`token_hash\`)`,
      );

      // JoinColumn con foreignKeyConstraintName exacto y relación RESTRICT/RESTRICT
      const joinCols = storage.joinColumns.filter(
        (jc) => jc.target === cfg.EntityClass,
      );
      expect(joinCols).toHaveLength(1);
      expect(joinCols[0].name).toBe('usuario_id');
      expect(joinCols[0].foreignKeyConstraintName).toBe(cfg.fkName);

      const relation = storage.relations.find(
        (r) => r.target === cfg.EntityClass && r.propertyName === 'usuario',
      );
      expect(relation?.options.onDelete).toBe('RESTRICT');
      expect(relation?.options.onUpdate).toBe('RESTRICT');

      expect(upDdl).toContain(
        `ADD CONSTRAINT \`${joinCols[0].foreignKeyConstraintName}\` FOREIGN KEY (\`${joinCols[0].name}\`) REFERENCES \`usuarios\` (\`id\`) ON DELETE ${relation?.options.onDelete} ON UPDATE ${relation?.options.onUpdate}`,
      );

      // CHECKs nombrados y coincidentes con DDL
      const checks = storage.checks.filter(
        (chk) => chk.target === cfg.EntityClass,
      );
      expect(checks).toHaveLength(2);
      expect(checks.map((c) => c.name)).toEqual(
        expect.arrayContaining([cfg.boolCheckName, cfg.expCheckName]),
      );
      for (const chk of checks) {
        expect(chk.expression).not.toMatch(/\bNOW\b|\bUTC_TIMESTAMP\b/i);
        expect(upDdl).toContain(
          `ADD CONSTRAINT \`${chk.name}\` CHECK (${chk.expression})`,
        );
      }
    }
  });

  it('ejecuta preflight de ambas tablas vacías antes del primer ALTER en up() y reemplaza token varchar(64)/CASCADE por token_hash binary(32)/RESTRICT + CHECKs', async () => {
    const migration = new HashedAuthTokens1800000000008();
    const { runner, queries } = createAuthTokenMockRunner();

    expect(migration.name).toBe('HashedAuthTokens1800000000008');

    await migration.up(runner);

    expect(queries).toHaveLength(4);
    expect(queries[0]).toBe(
      'SELECT COUNT(*) AS row_count FROM `refresh_tokens`',
    );
    expect(queries[1]).toBe(
      'SELECT COUNT(*) AS row_count FROM `password_reset_tokens`',
    );

    const alterRefresh = queries[2];
    expect(alterRefresh).toContain('ALTER TABLE `refresh_tokens`');
    expect(alterRefresh).toContain(
      'DROP FOREIGN KEY `FK_c8349fdadc1bc791125bdd8c855`',
    );
    expect(alterRefresh).toContain(
      'DROP INDEX `UQ_4542dd2f38a61354a040ba9fd57`',
    );
    expect(alterRefresh).toContain('DROP COLUMN `token`');
    expect(alterRefresh).toContain(
      'ADD COLUMN `token_hash` binary(32) NOT NULL AFTER `usuario_id`',
    );
    expect(alterRefresh).toContain(
      'ADD UNIQUE KEY `uq_refresh_tokens_token_hash` (`token_hash`)',
    );
    expect(alterRefresh).toContain(
      'ADD CONSTRAINT `fk_refresh_tokens_usuario_id` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT',
    );

    const alterReset = queries[3];
    expect(alterReset).toContain('ALTER TABLE `password_reset_tokens`');
    expect(alterReset).toContain(
      'DROP FOREIGN KEY `FK_115e409c8f4f906792458ca4e81`',
    );
    expect(alterReset).toContain(
      'DROP INDEX `UQ_ab673f0e63eac966762155508ee`',
    );
    expect(alterReset).toContain('DROP COLUMN `token`');
    expect(alterReset).toContain(
      'ADD COLUMN `token_hash` binary(32) NOT NULL AFTER `usuario_id`',
    );
    expect(alterReset).toContain(
      'ADD UNIQUE KEY `uq_password_reset_tokens_token_hash` (`token_hash`)',
    );
    expect(alterReset).toContain(
      'ADD CONSTRAINT `fk_password_reset_tokens_usuario_id` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT',
    );
  });

  it('aborta antes del primer ALTER en up() y down() si cualquiera de las dos tablas contiene filas', async () => {
    const migration = new HashedAuthTokens1800000000008();

    const nonEmptyRefresh = createAuthTokenMockRunner({ refresh_tokens: 2 });
    await expect(migration.up(nonEmptyRefresh.runner)).rejects.toThrow(
      /refresh_tokens.*contiene 2 fila/i,
    );
    expect(nonEmptyRefresh.queries).toEqual([
      'SELECT COUNT(*) AS row_count FROM `refresh_tokens`',
    ]);

    const nonEmptyReset = createAuthTokenMockRunner({
      refresh_tokens: 0,
      password_reset_tokens: 1,
    });
    await expect(migration.up(nonEmptyReset.runner)).rejects.toThrow(
      /password_reset_tokens.*contiene 1 fila/i,
    );
    expect(nonEmptyReset.queries).toEqual([
      'SELECT COUNT(*) AS row_count FROM `refresh_tokens`',
      'SELECT COUNT(*) AS row_count FROM `password_reset_tokens`',
    ]);

    const nonEmptyDown = createAuthTokenMockRunner({
      password_reset_tokens: 3,
    });
    await expect(migration.down(nonEmptyDown.runner)).rejects.toThrow(
      /password_reset_tokens.*contiene 3 fila/i,
    );
    expect(nonEmptyDown.queries).toEqual([
      'SELECT COUNT(*) AS row_count FROM `password_reset_tokens`',
    ]);
  });

  it('restaura el schema/nombres L1 en down() solo sobre tablas vacías y mantiene el registro ejecutable INCOMPLETE', async () => {
    const migration = new HashedAuthTokens1800000000008();
    const { runner, queries } = createAuthTokenMockRunner();

    await migration.down(runner);

    expect(queries).toHaveLength(4);
    expect(queries[0]).toBe(
      'SELECT COUNT(*) AS row_count FROM `password_reset_tokens`',
    );
    expect(queries[1]).toBe(
      'SELECT COUNT(*) AS row_count FROM `refresh_tokens`',
    );
    expect(queries[2]).toContain('ALTER TABLE `password_reset_tokens`');
    expect(queries[2]).toContain(
      'ADD UNIQUE KEY `UQ_ab673f0e63eac966762155508ee` (`token`)',
    );
    expect(queries[2]).toContain(
      'ADD CONSTRAINT `FK_115e409c8f4f906792458ca4e81` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE ON UPDATE NO ACTION',
    );
    expect(queries[3]).toContain('ALTER TABLE `refresh_tokens`');
    expect(queries[3]).toContain(
      'ADD UNIQUE KEY `UQ_4542dd2f38a61354a040ba9fd57` (`token`)',
    );
    expect(queries[3]).toContain(
      'ADD CONSTRAINT `FK_c8349fdadc1bc791125bdd8c855` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE ON UPDATE NO ACTION',
    );

    expect(BASELINE_REGISTRY_STATUS).toBe('INCOMPLETE');
    expect(() => getExecutableBaselineRegistry()).toThrow(
      /status=INCOMPLETE/i,
    );
  });
});
