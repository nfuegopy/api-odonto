import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * OD-006-G05 — Migración 04: roles de PLATAFORMA y asignaciones (solo esquema).
 *
 * - `platform_roles` (catálogo: code UNIQUE, name, description) separado de
 *   `clinic_roles` (G06) y de la tabla legacy `roles`.
 * - `user_platform_roles` (asignación): UNIQUE(user_id, role_id), status
 *   active|revoked con revoked_at coherente, version >= 1, FKs RESTRICT/RESTRICT.
 * - Timestamps DATETIME(6) con DEFAULT CURRENT_TIMESTAMP(6): registran UTC porque
 *   cada conexión fija SESSION time_zone='+00:00' (F1, requisito de este ticket).
 * - CHECKs deterministas y NULL-safe de la misma fila, sin NOW()/subconsultas.
 * - Sin INSERT/UPDATE/DELETE: cero roles y cero asignaciones (seeds en G11).
 * - up aborta si alguna tabla ya existe (no adopta esquemas previos).
 * - down en orden inverso, solo con ambas tablas vacías y sin FOREIGN_KEY_CHECKS=0.
 * - Depende de la migración 02. Código no ejecutado contra MySQL (DB1/G12 pendiente).
 * - Decisiones: docs/OD_006_DECISIONES_L3.md (R-L3-06, R-L3-07, R-L3-08, R-L3-08b).
 */
export const PLATFORM_ROLES_TABLES_EXIST_PREFLIGHT_SQL = [
  'SELECT COUNT(*) AS `total` FROM `information_schema`.`tables`',
  "WHERE `table_schema` = DATABASE() AND `table_name` IN ('platform_roles', 'user_platform_roles')",
].join(' ');

export const USER_PLATFORM_ROLES_EMPTY_PREFLIGHT_SQL =
  'SELECT COUNT(*) AS `total` FROM `user_platform_roles`' as const;

export const PLATFORM_ROLES_EMPTY_PREFLIGHT_SQL =
  'SELECT COUNT(*) AS `total` FROM `platform_roles`' as const;

export const PLATFORM_ROLES_CREATE_SQL = [
  'CREATE TABLE `platform_roles` (',
  '  `id` int unsigned NOT NULL AUTO_INCREMENT,',
  '  `code` varchar(64) NOT NULL,',
  '  `name` varchar(100) NOT NULL,',
  '  `description` text NULL,',
  '  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),',
  '  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),',
  '  PRIMARY KEY (`id`),',
  '  UNIQUE KEY `uq_platform_roles_code` (`code`)',
  ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
].join('\n');

export const USER_PLATFORM_ROLES_CREATE_SQL = [
  'CREATE TABLE `user_platform_roles` (',
  '  `id` int unsigned NOT NULL AUTO_INCREMENT,',
  '  `user_id` int unsigned NOT NULL,',
  '  `role_id` int unsigned NOT NULL,',
  "  `status` varchar(20) NOT NULL DEFAULT 'active',",
  '  `revoked_at` datetime(6) NULL,',
  '  `version` int unsigned NOT NULL DEFAULT 1,',
  '  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),',
  '  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),',
  '  PRIMARY KEY (`id`),',
  '  UNIQUE KEY `uq_user_platform_roles_user_role` (`user_id`, `role_id`),',
  '  KEY `idx_user_platform_roles_role_id` (`role_id`),',
  '  CONSTRAINT `fk_user_platform_roles_user_id` FOREIGN KEY (`user_id`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_user_platform_roles_role_id` FOREIGN KEY (`role_id`) REFERENCES `platform_roles` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  "  CONSTRAINT `chk_user_platform_roles_status` CHECK (`status` IN ('active', 'revoked')),",
  "  CONSTRAINT `chk_user_platform_roles_revocation` CHECK ((`status` = 'active' AND `revoked_at` IS NULL) OR (`status` = 'revoked' AND `revoked_at` IS NOT NULL)),",
  '  CONSTRAINT `chk_user_platform_roles_version` CHECK (`version` >= 1)',
  ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
].join('\n');

export const USER_PLATFORM_ROLES_DROP_SQL =
  'DROP TABLE `user_platform_roles`' as const;

export const PLATFORM_ROLES_DROP_SQL = 'DROP TABLE `platform_roles`' as const;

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

export class PlatformRoles1800000000004 implements MigrationInterface {
  public readonly name = 'PlatformRoles1800000000004';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const existing = extractSingleCount(
      await queryRunner.query(PLATFORM_ROLES_TABLES_EXIST_PREFLIGHT_SQL),
    );
    if (existing !== 0) {
      throw new Error(
        'Migración 1800000000004 (up) abortada antes de DDL: platform_roles/user_platform_roles ya existen o el preflight es ilegible.',
      );
    }
    await queryRunner.query(PLATFORM_ROLES_CREATE_SQL);
    await queryRunner.query(USER_PLATFORM_ROLES_CREATE_SQL);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const assignments = extractSingleCount(
      await queryRunner.query(USER_PLATFORM_ROLES_EMPTY_PREFLIGHT_SQL),
    );
    const roles = extractSingleCount(
      await queryRunner.query(PLATFORM_ROLES_EMPTY_PREFLIGHT_SQL),
    );
    if (assignments !== 0 || roles !== 0) {
      throw new Error(
        'Migración 1800000000004 (down) abortada antes de DDL: user_platform_roles o platform_roles no están vacías o el preflight es ilegible.',
      );
    }
    await queryRunner.query(USER_PLATFORM_ROLES_DROP_SQL);
    await queryRunner.query(PLATFORM_ROLES_DROP_SQL);
  }
}
