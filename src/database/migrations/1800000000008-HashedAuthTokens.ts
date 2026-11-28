import type { MigrationInterface, QueryRunner } from 'typeorm';

const AUTH_TOKEN_TABLES = [
  'refresh_tokens',
  'password_reset_tokens',
] as const;

type AuthTokenTableName = (typeof AUTH_TOKEN_TABLES)[number];

function extractRowCount(result: unknown): number | null {
  if (!Array.isArray(result) || result.length !== 1) {
    return null;
  }

  const row = result[0];
  if (typeof row !== 'object' || row === null) {
    return null;
  }

  const record = row as Record<string, unknown>;
  const raw =
    record.row_count ??
    record.count ??
    record['COUNT(*)'] ??
    Object.values(record)[0];

  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 0) {
    return raw;
  }

  if (typeof raw === 'string' && /^\d+$/.test(raw.trim())) {
    return Number.parseInt(raw.trim(), 10);
  }

  return null;
}

async function assertEmptyAuthTokenTablesBeforeDdl(
  queryRunner: QueryRunner,
  direction: 'up' | 'down',
  tables: readonly AuthTokenTableName[],
): Promise<void> {
  for (const table of tables) {
    const result = await queryRunner.query(
      `SELECT COUNT(*) AS row_count FROM \`${table}\``,
    );
    const count = extractRowCount(result);

    if (count === null) {
      throw new Error(
        `Preflight inválido en HashedAuthTokens1800000000008 (${direction}): no se pudo verificar vaciado de "${table}".`,
      );
    }

    if (count > 0) {
      throw new Error(
        `Preflight rechazado en HashedAuthTokens1800000000008 (${direction}): la tabla "${table}" contiene ${count} fila(s). Prohibido convertir, truncar o reconstruir secretos automáticamente.`,
      );
    }
  }
}

export class HashedAuthTokens1800000000008 implements MigrationInterface {
  public readonly name = 'HashedAuthTokens1800000000008';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await assertEmptyAuthTokenTablesBeforeDdl(queryRunner, 'up', [
      'refresh_tokens',
      'password_reset_tokens',
    ]);

    await queryRunner.query(
      [
        'ALTER TABLE `refresh_tokens`',
        '  DROP FOREIGN KEY `FK_c8349fdadc1bc791125bdd8c855`,',
        '  DROP INDEX `UQ_4542dd2f38a61354a040ba9fd57`,',
        '  DROP COLUMN `token`,',
        '  ADD COLUMN `token_hash` binary(32) NOT NULL AFTER `usuario_id`,',
        '  ADD UNIQUE KEY `uq_refresh_tokens_token_hash` (`token_hash`),',
        '  ADD CONSTRAINT `fk_refresh_tokens_usuario_id` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
        '  ADD CONSTRAINT `chk_refresh_tokens_revocado_bool` CHECK (`revocado` IN (0, 1)),',
        '  ADD CONSTRAINT `chk_refresh_tokens_expira_after_created` CHECK (`expira_en` > `created_at`)',
      ].join('\n'),
    );

    await queryRunner.query(
      [
        'ALTER TABLE `password_reset_tokens`',
        '  DROP FOREIGN KEY `FK_115e409c8f4f906792458ca4e81`,',
        '  DROP INDEX `UQ_ab673f0e63eac966762155508ee`,',
        '  DROP COLUMN `token`,',
        '  ADD COLUMN `token_hash` binary(32) NOT NULL AFTER `usuario_id`,',
        '  ADD UNIQUE KEY `uq_password_reset_tokens_token_hash` (`token_hash`),',
        '  ADD CONSTRAINT `fk_password_reset_tokens_usuario_id` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
        '  ADD CONSTRAINT `chk_password_reset_tokens_usado_bool` CHECK (`usado` IN (0, 1)),',
        '  ADD CONSTRAINT `chk_password_reset_tokens_expira_after_created` CHECK (`expira_en` > `created_at`)',
      ].join('\n'),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await assertEmptyAuthTokenTablesBeforeDdl(queryRunner, 'down', [
      'password_reset_tokens',
      'refresh_tokens',
    ]);

    await queryRunner.query(
      [
        'ALTER TABLE `password_reset_tokens`',
        '  DROP CHECK `chk_password_reset_tokens_expira_after_created`,',
        '  DROP CHECK `chk_password_reset_tokens_usado_bool`,',
        '  DROP FOREIGN KEY `fk_password_reset_tokens_usuario_id`,',
        '  DROP INDEX `uq_password_reset_tokens_token_hash`,',
        '  DROP COLUMN `token_hash`,',
        '  ADD COLUMN `token` varchar(64) NOT NULL AFTER `usuario_id`,',
        '  ADD UNIQUE KEY `UQ_ab673f0e63eac966762155508ee` (`token`),',
        '  ADD CONSTRAINT `FK_115e409c8f4f906792458ca4e81` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE ON UPDATE NO ACTION',
      ].join('\n'),
    );

    await queryRunner.query(
      [
        'ALTER TABLE `refresh_tokens`',
        '  DROP CHECK `chk_refresh_tokens_expira_after_created`,',
        '  DROP CHECK `chk_refresh_tokens_revocado_bool`,',
        '  DROP FOREIGN KEY `fk_refresh_tokens_usuario_id`,',
        '  DROP INDEX `uq_refresh_tokens_token_hash`,',
        '  DROP COLUMN `token_hash`,',
        '  ADD COLUMN `token` varchar(64) NOT NULL AFTER `usuario_id`,',
        '  ADD UNIQUE KEY `UQ_4542dd2f38a61354a040ba9fd57` (`token`),',
        '  ADD CONSTRAINT `FK_c8349fdadc1bc791125bdd8c855` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE ON UPDATE NO ACTION',
      ].join('\n'),
    );
  }
}
