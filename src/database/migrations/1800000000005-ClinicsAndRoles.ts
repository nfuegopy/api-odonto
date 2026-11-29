import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * OD-006-G06 — Migración 05: clínicas y catálogos de roles/permisos clínicos (solo esquema).
 *
 * - `clinics`: raíz del tenant; status active|suspended|disabled SIN default (lo fija
 *   el servicio de alta); code opcional y único; sin datos fiscales.
 * - `clinic_roles` / `clinic_permissions`: catálogos GLOBALES (sin clinic_id), code UNIQUE.
 * - `clinic_role_permissions`: UNIQUE(role_id, permission_id), FKs RESTRICT/RESTRICT solo
 *   hacia los catálogos clínicos (nunca platform_roles, usuarios ni la tabla legacy roles);
 *   sin estado, solo created_at.
 * - Timestamps DATETIME(6) con DEFAULT CURRENT_TIMESTAMP(6): UTC por la sesión de F1.
 * - CHECK deterministas y NULL-safe, sin NOW()/subconsultas. Sin INSERT/UPDATE/DELETE:
 *   cero clínicas, roles y permisos (seeds en G11; staff_future sin permisos).
 * - up aborta si alguna tabla ya existe; down en orden inverso, solo con las cuatro
 *   tablas vacías, sin FOREIGN_KEY_CHECKS=0.
 * - Riesgo R-L3-14: el DDL de MySQL hace commits implícitos; un fallo entre CREATE TABLE
 *   deja tablas parciales (recuperación manual en DB1).
 * - Depende de la migración 02. Código no ejecutado contra MySQL (DB1/G12 pendiente).
 */
export const CLINICS_TABLES_EXIST_PREFLIGHT_SQL = [
  'SELECT COUNT(*) AS `total` FROM `information_schema`.`tables`',
  "WHERE `table_schema` = DATABASE() AND `table_name` IN ('clinics', 'clinic_roles', 'clinic_permissions', 'clinic_role_permissions')",
].join(' ');

export const CLINIC_ROLE_PERMISSIONS_EMPTY_PREFLIGHT_SQL =
  'SELECT COUNT(*) AS `total` FROM `clinic_role_permissions`' as const;
export const CLINIC_PERMISSIONS_EMPTY_PREFLIGHT_SQL =
  'SELECT COUNT(*) AS `total` FROM `clinic_permissions`' as const;
export const CLINIC_ROLES_EMPTY_PREFLIGHT_SQL =
  'SELECT COUNT(*) AS `total` FROM `clinic_roles`' as const;
export const CLINICS_EMPTY_PREFLIGHT_SQL =
  'SELECT COUNT(*) AS `total` FROM `clinics`' as const;

export const CLINICS_CREATE_SQL = [
  'CREATE TABLE `clinics` (',
  '  `id` int unsigned NOT NULL AUTO_INCREMENT,',
  '  `name` varchar(150) NOT NULL,',
  '  `code` varchar(64) NULL,',
  '  `status` varchar(20) NOT NULL,',
  '  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),',
  '  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),',
  '  PRIMARY KEY (`id`),',
  '  UNIQUE KEY `uq_clinics_code` (`code`),',
  "  CONSTRAINT `chk_clinics_status` CHECK (`status` IN ('active', 'suspended', 'disabled'))",
  ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
].join('\n');

export const CLINIC_ROLES_CREATE_SQL = [
  'CREATE TABLE `clinic_roles` (',
  '  `id` int unsigned NOT NULL AUTO_INCREMENT,',
  '  `code` varchar(64) NOT NULL,',
  '  `name` varchar(100) NOT NULL,',
  '  `description` text NULL,',
  '  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),',
  '  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),',
  '  PRIMARY KEY (`id`),',
  '  UNIQUE KEY `uq_clinic_roles_code` (`code`)',
  ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
].join('\n');

export const CLINIC_PERMISSIONS_CREATE_SQL = [
  'CREATE TABLE `clinic_permissions` (',
  '  `id` int unsigned NOT NULL AUTO_INCREMENT,',
  '  `code` varchar(100) NOT NULL,',
  '  `name` varchar(150) NOT NULL,',
  '  `description` text NULL,',
  '  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),',
  '  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),',
  '  PRIMARY KEY (`id`),',
  '  UNIQUE KEY `uq_clinic_permissions_code` (`code`)',
  ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
].join('\n');

export const CLINIC_ROLE_PERMISSIONS_CREATE_SQL = [
  'CREATE TABLE `clinic_role_permissions` (',
  '  `id` int unsigned NOT NULL AUTO_INCREMENT,',
  '  `role_id` int unsigned NOT NULL,',
  '  `permission_id` int unsigned NOT NULL,',
  '  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),',
  '  PRIMARY KEY (`id`),',
  '  UNIQUE KEY `uq_clinic_role_permissions_role_permission` (`role_id`, `permission_id`),',
  '  KEY `idx_clinic_role_permissions_permission_id` (`permission_id`),',
  '  CONSTRAINT `fk_clinic_role_permissions_role_id` FOREIGN KEY (`role_id`) REFERENCES `clinic_roles` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_clinic_role_permissions_permission_id` FOREIGN KEY (`permission_id`) REFERENCES `clinic_permissions` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT',
  ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
].join('\n');

/** Orden de creación (respeta FKs); down usa el orden inverso. */
export const CLINICS_AND_ROLES_CREATE_ORDER = [
  CLINICS_CREATE_SQL,
  CLINIC_ROLES_CREATE_SQL,
  CLINIC_PERMISSIONS_CREATE_SQL,
  CLINIC_ROLE_PERMISSIONS_CREATE_SQL,
] as const;

export const CLINICS_AND_ROLES_EMPTY_PREFLIGHTS = [
  CLINIC_ROLE_PERMISSIONS_EMPTY_PREFLIGHT_SQL,
  CLINIC_PERMISSIONS_EMPTY_PREFLIGHT_SQL,
  CLINIC_ROLES_EMPTY_PREFLIGHT_SQL,
  CLINICS_EMPTY_PREFLIGHT_SQL,
] as const;

export const CLINICS_AND_ROLES_DROP_ORDER = [
  'DROP TABLE `clinic_role_permissions`',
  'DROP TABLE `clinic_permissions`',
  'DROP TABLE `clinic_roles`',
  'DROP TABLE `clinics`',
] as const;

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

export class ClinicsAndRoles1800000000005 implements MigrationInterface {
  public readonly name = 'ClinicsAndRoles1800000000005';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const existing = extractSingleCount(
      await queryRunner.query(CLINICS_TABLES_EXIST_PREFLIGHT_SQL),
    );
    if (existing !== 0) {
      throw new Error(
        'Migración 1800000000005 (up) abortada antes de DDL: alguna tabla de clínicas/roles/permisos ya existe o el preflight es ilegible.',
      );
    }
    for (const sql of CLINICS_AND_ROLES_CREATE_ORDER) {
      await queryRunner.query(sql);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const counts: Array<number | null> = [];
    for (const sql of CLINICS_AND_ROLES_EMPTY_PREFLIGHTS) {
      counts.push(extractSingleCount(await queryRunner.query(sql)));
    }
    if (counts.some((count) => count !== 0)) {
      throw new Error(
        'Migración 1800000000005 (down) abortada antes de DDL: alguna tabla de clínicas/roles/permisos no está vacía o el preflight es ilegible.',
      );
    }
    for (const sql of CLINICS_AND_ROLES_DROP_ORDER) {
      await queryRunner.query(sql);
    }
  }
}
