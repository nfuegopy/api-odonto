import { getMetadataArgsStorage, type QueryRunner } from 'typeorm';
import {
  BASELINE_REGISTRY_STATUS,
  getExecutableBaselineRegistry,
} from '../baseline.registry';
import {
  EMAIL_VERIFICATION_DOWN_SQL,
  EMAIL_VERIFICATION_TOKENS_EMPTY_PREFLIGHT_SQL,
  EMAIL_VERIFICATION_UP_SQL,
  EmailVerification1800000000003,
} from '../migrations/1800000000003-EmailVerification';
import {
  EMAIL_VERIFICATION_PURPOSE,
  EmailVerificationToken,
} from '../../identidad/entities/email-verification-token.entity';
import { Usuario } from '../../gestion/usuarios/entities/usuario.entity';

function createRunner(preflightResult: unknown = undefined): {
  runner: QueryRunner;
  queries: string[];
} {
  const queries: string[] = [];
  const runner = {
    query: jest.fn(async (sql: string) => {
      queries.push(sql);
      return sql === EMAIL_VERIFICATION_TOKENS_EMPTY_PREFLIGHT_SQL
        ? preflightResult
        : undefined;
    }),
  } as unknown as QueryRunner;
  return { runner, queries };
}

describe('OD-006-G04 — migración 03 email_verification_tokens', () => {
  it('nombre exacto y registro ejecutable aún INCOMPLETE', () => {
    expect(new EmailVerification1800000000003().name).toBe(
      'EmailVerification1800000000003',
    );
    expect(BASELINE_REGISTRY_STATUS).toBe('INCOMPLETE');
    expect(() => getExecutableBaselineRegistry()).toThrow(/status=INCOMPLETE/i);
  });

  it('up crea una única tabla con tipos, UNIQUE, FK RESTRICT y CHECKs exactos', async () => {
    const { runner, queries } = createRunner();
    await new EmailVerification1800000000003().up(runner);
    expect(queries).toEqual([EMAIL_VERIFICATION_UP_SQL]);

    const sql = EMAIL_VERIFICATION_UP_SQL;
    for (const fragment of [
      'CREATE TABLE `email_verification_tokens`',
      '`id` int unsigned NOT NULL AUTO_INCREMENT',
      '`user_id` int unsigned NOT NULL',
      "`purpose` varchar(32) NOT NULL DEFAULT 'email_verification'",
      '`email_normalized` varchar(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL',
      '`email_version` int unsigned NOT NULL',
      '`token_hash` binary(32) NOT NULL',
      '`active_slot` tinyint unsigned NULL DEFAULT 1',
      '`created_at` datetime(6) NOT NULL',
      '`expires_at` datetime(6) NOT NULL',
      '`consumed_at` datetime(6) NULL',
      '`revoked_at` datetime(6) NULL',
      'UNIQUE KEY `uq_email_verification_tokens_token_hash` (`token_hash`)',
      'UNIQUE KEY `uq_email_verification_tokens_user_purpose_slot` (`user_id`, `purpose`, `active_slot`)',
      'CONSTRAINT `fk_email_verification_tokens_user_id` FOREIGN KEY (`user_id`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT',
      "CHECK (`purpose` = 'email_verification')",
      'CHECK ((`consumed_at` IS NULL AND `revoked_at` IS NULL AND `active_slot` IS NOT NULL AND `active_slot` = 1) OR ((`consumed_at` IS NOT NULL OR `revoked_at` IS NOT NULL) AND `active_slot` IS NULL))',
      'CHECK (NOT (`consumed_at` IS NOT NULL AND `revoked_at` IS NOT NULL))',
      'CHECK (`expires_at` > `created_at`)',
      'CHECK (`email_version` >= 1)',
      'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
    ]) {
      expect(sql).toContain(fragment);
    }
  });

  it('sin token plaintext, NOW, CASCADE/SET NULL, datos ni otras tablas', () => {
    const sql = EMAIL_VERIFICATION_UP_SQL;
    expect(sql).not.toMatch(/`token`\s|plain|varchar\(64\)/i);
    expect(sql).not.toMatch(/NOW\(|CURRENT_TIMESTAMP|UTC_TIMESTAMP|SELECT/i);
    expect(sql).not.toMatch(/CASCADE|SET NULL|NO ACTION/i);
    expect(sql).not.toMatch(/\bINSERT\b|\bUPDATE `|FOREIGN_KEY_CHECKS/i);
    expect(sql.match(/CREATE TABLE/g)).toHaveLength(1);
    // No incluye email_version en el slot: reenviar no habilita segundo token.
    expect(sql).not.toMatch(/uq_email_verification_tokens_user_purpose_slot` \([^)]*email_version/);
  });

  it('down con tabla vacía elimina solo esa tabla', async () => {
    const { runner, queries } = createRunner([{ total: '0' }]);
    await new EmailVerification1800000000003().down(runner);
    expect(queries).toEqual([
      EMAIL_VERIFICATION_TOKENS_EMPTY_PREFLIGHT_SQL,
      EMAIL_VERIFICATION_DOWN_SQL,
    ]);
  });

  it.each([
    ['filas existentes', [{ total: 5 }]],
    ['forma inesperada', [{}]],
    ['indefinido', undefined],
  ])('down aborta sin DDL ante %s', async (_c, result) => {
    const { runner, queries } = createRunner(result);
    await expect(
      new EmailVerification1800000000003().down(runner),
    ).rejects.toThrow(/abortada antes de DDL/);
    expect(queries).toEqual([EMAIL_VERIFICATION_TOKENS_EMPTY_PREFLIGHT_SQL]);
  });
});

describe('OD-006-G04 — metadata EmailVerificationToken (sin conexión)', () => {
  const storage = getMetadataArgsStorage();
  const column = (prop: string) => {
    const found = storage.columns.find(
      (c) => c.target === EmailVerificationToken && c.propertyName === prop,
    );
    if (!found) throw new Error(`columna ${prop} ausente`);
    return found.options;
  };

  it('tabla y propósito fijo', () => {
    const table = storage.tables.find((t) => t.target === EmailVerificationToken);
    expect(table?.name).toBe('email_verification_tokens');
    expect(EMAIL_VERIFICATION_PURPOSE).toBe('email_verification');
  });

  it('columnas coherentes con el DDL y sin columna plaintext', () => {
    expect(column('user_id')).toMatchObject({ type: 'int', unsigned: true, nullable: false });
    expect(column('purpose')).toMatchObject({
      type: 'varchar',
      length: 32,
      nullable: false,
      default: 'email_verification',
    });
    expect(column('email_normalized')).toMatchObject({
      type: 'varchar',
      length: 255,
      charset: 'ascii',
      collation: 'ascii_bin',
      nullable: false,
    });
    expect(column('email_version')).toMatchObject({ type: 'int', unsigned: true, nullable: false });
    expect(column('token_hash')).toMatchObject({ type: 'binary', length: 32, nullable: false });
    expect(column('active_slot')).toMatchObject({
      type: 'tinyint',
      unsigned: true,
      nullable: true,
      default: 1,
    });
    for (const prop of ['created_at', 'expires_at']) {
      expect(column(prop)).toMatchObject({ type: 'datetime', precision: 6, nullable: false });
      expect(column(prop).default).toBeUndefined();
    }
    for (const prop of ['consumed_at', 'revoked_at']) {
      expect(column(prop)).toMatchObject({ type: 'datetime', precision: 6, nullable: true });
    }
    const props = storage.columns
      .filter((c) => c.target === EmailVerificationToken)
      .map((c) => c.propertyName);
    expect(props).not.toContain('token');
  });

  it('índices UNIQUE y FK con los mismos nombres que el DDL', () => {
    const indices = storage.indices.filter((i) => i.target === EmailVerificationToken);
    expect(
      indices.find((i) => i.name === 'uq_email_verification_tokens_token_hash'),
    ).toMatchObject({ unique: true, columns: ['token_hash'] });
    expect(
      indices.find((i) => i.name === 'uq_email_verification_tokens_user_purpose_slot'),
    ).toMatchObject({ unique: true, columns: ['user_id', 'purpose', 'active_slot'] });

    const rel = storage.relations.find(
      (r) => r.target === EmailVerificationToken && r.propertyName === 'user',
    );
    expect(rel?.options).toMatchObject({
      nullable: false,
      onDelete: 'RESTRICT',
      onUpdate: 'RESTRICT',
    });
    expect((rel?.type as () => unknown)()).toBe(Usuario);

    const join = storage.joinColumns.find(
      (j) => j.target === EmailVerificationToken && j.propertyName === 'user',
    );
    expect(join).toMatchObject({
      name: 'user_id',
      foreignKeyConstraintName: 'fk_email_verification_tokens_user_id',
    });
  });
});
