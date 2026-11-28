import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * OD-006-G04 — Migración 03: `email_verification_tokens` (solo esquema).
 *
 * - token_hash binary(32) UNIQUE; nunca columna de token en claro.
 * - purpose fijo `email_verification` (CHECK); slot único por usuario/purpose.
 * - CHECKs NULL-safe de la misma fila, sin NOW/UTC_TIMESTAMP ni subqueries; ninguna
 *   columna con CHECK tiene acción referencial (FK usuario RESTRICT/RESTRICT).
 * - created_at/expires_at sin default de BD: reloj UTC del servicio.
 * - down solo con tabla vacía (no destruye tokens). Sin datos ni emisión.
 * - Código no ejecutado contra MySQL (OD-006-DB1 pendiente).
 */
export const EMAIL_VERIFICATION_TOKENS_EMPTY_PREFLIGHT_SQL =
  'SELECT COUNT(*) AS `total` FROM `email_verification_tokens`' as const;

export const EMAIL_VERIFICATION_UP_SQL = [
  'CREATE TABLE `email_verification_tokens` (',
  '  `id` int unsigned NOT NULL AUTO_INCREMENT,',
  '  `user_id` int unsigned NOT NULL,',
  "  `purpose` varchar(32) NOT NULL DEFAULT 'email_verification',",
  '  `email_normalized` varchar(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,',
  '  `email_version` int unsigned NOT NULL,',
  '  `token_hash` binary(32) NOT NULL,',
  '  `active_slot` tinyint unsigned NULL DEFAULT 1,',
  '  `created_at` datetime(6) NOT NULL,',
  '  `expires_at` datetime(6) NOT NULL,',
  '  `consumed_at` datetime(6) NULL,',
  '  `revoked_at` datetime(6) NULL,',
  '  PRIMARY KEY (`id`),',
  '  UNIQUE KEY `uq_email_verification_tokens_token_hash` (`token_hash`),',
  '  UNIQUE KEY `uq_email_verification_tokens_user_purpose_slot` (`user_id`, `purpose`, `active_slot`),',
  '  CONSTRAINT `fk_email_verification_tokens_user_id` FOREIGN KEY (`user_id`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  "  CONSTRAINT `chk_email_verification_tokens_purpose` CHECK (`purpose` = 'email_verification'),",
  '  CONSTRAINT `chk_email_verification_tokens_active_slot` CHECK ((`consumed_at` IS NULL AND `revoked_at` IS NULL AND `active_slot` IS NOT NULL AND `active_slot` = 1) OR ((`consumed_at` IS NOT NULL OR `revoked_at` IS NOT NULL) AND `active_slot` IS NULL)),',
  '  CONSTRAINT `chk_email_verification_tokens_terminal_exclusive` CHECK (NOT (`consumed_at` IS NOT NULL AND `revoked_at` IS NOT NULL)),',
  '  CONSTRAINT `chk_email_verification_tokens_expiry` CHECK (`expires_at` > `created_at`),',
  '  CONSTRAINT `chk_email_verification_tokens_email_version` CHECK (`email_version` >= 1),',
  '  CONSTRAINT `chk_email_verification_tokens_email_normalized` CHECK (CHAR_LENGTH(`email_normalized`) > 0 AND `email_normalized` = LOWER(TRIM(`email_normalized`)))',
  ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
].join('\n');

export const EMAIL_VERIFICATION_DOWN_SQL =
  'DROP TABLE `email_verification_tokens`' as const;

function extractSingleCount(result: unknown): number | null {
  if (!Array.isArray(result) || result.length !== 1) {
    return null;
  }
  const row: unknown = result[0];
  if (typeof row !== 'object' || row === null) {
    return null;
  }
  const raw = (row as Record<string, unknown>).total;
  if (typeof raw === 'number' && Number.isInteger(raw)) {
    return raw;
  }
  if (typeof raw === 'string' && /^\d+$/.test(raw)) {
    return Number(raw);
  }
  return null;
}

export class EmailVerification1800000000003 implements MigrationInterface {
  public readonly name = 'EmailVerification1800000000003';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(EMAIL_VERIFICATION_UP_SQL);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const total = extractSingleCount(
      await queryRunner.query(EMAIL_VERIFICATION_TOKENS_EMPTY_PREFLIGHT_SQL),
    );
    if (total !== 0) {
      throw new Error(
        'Migración 1800000000003 (down) abortada antes de DDL: email_verification_tokens no está vacía o el preflight es ilegible.',
      );
    }
    await queryRunner.query(EMAIL_VERIFICATION_DOWN_SQL);
  }
}
