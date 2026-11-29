import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * OD-006-G07 — Migración 06: membresías multirrol y empleados de clínica (solo esquema).
 *
 * - `clinic_memberships`: UNIQUE(clinic_id, user_id), UNIQUE(clinic_id, id) (destino de
 *   las FKs compuestas), índice (user_id, status); status active|suspended|revoked SIN
 *   default (R-L3-15) con fechas coherentes; authz_version >= 1. Sin rol singular.
 * - `clinic_membership_roles`: PK compuesta (clinic_id, membership_id, clinic_role_id);
 *   FK compuesta (clinic_id, membership_id) -> clinic_memberships(clinic_id, id); FK al
 *   catálogo clínico; status active|revoked SIN default con revoked_at coherente.
 * - `clinic_employees`: clinic_id NOT NULL; membership_id NULL (empleado sin acceso);
 *   FK compuesta (clinic_id, membership_id) de la MISMA clínica; UNIQUE(clinic_id,
 *   employee_code), UNIQUE(clinic_id, membership_id), UNIQUE(clinic_id, id); status
 *   active|inactive SIN default. Sin email, password, rol ni persona_id (D-P5).
 * - FKs RESTRICT/RESTRICT; nunca hacia platform_roles, user_platform_roles ni `roles`.
 * - CHECK deterministas y NULL-safe de la misma fila, sin NOW()/subconsultas.
 * - Sin INSERT/UPDATE/DELETE: cero membresías, roles asignados y empleados.
 * - up aborta antes de DDL si alguna tabla ya existe o si falta una dependencia
 *   (clinics, clinic_roles, usuarios); down en orden inverso, solo con las tres tablas
 *   vacías, sin FOREIGN_KEY_CHECKS=0.
 * - Riesgo R-L3-14: el DDL de MySQL hace commits implícitos; un fallo entre CREATE TABLE
 *   deja tablas parciales (recuperación manual en DB1).
 * - Depende de 04 y 05 (manifiesto). Código no ejecutado contra MySQL (DB1/G12 pendiente).
 */
export const MEMBERSHIPS_TABLES_EXIST_PREFLIGHT_SQL = [
  'SELECT COUNT(*) AS `total` FROM `information_schema`.`tables`',
  "WHERE `table_schema` = DATABASE() AND `table_name` IN ('clinic_memberships', 'clinic_membership_roles', 'clinic_employees')",
].join(' ');

/** Tablas referenciadas por las FKs de 06; deben existir las tres. */
export const MEMBERSHIPS_DEPENDENCIES = [
  'clinics',
  'clinic_roles',
  'usuarios',
] as const;

export const MEMBERSHIPS_DEPENDENCIES_PREFLIGHT_SQL = [
  'SELECT COUNT(*) AS `total` FROM `information_schema`.`tables`',
  "WHERE `table_schema` = DATABASE() AND `table_name` IN ('clinics', 'clinic_roles', 'usuarios')",
].join(' ');

export const CLINIC_EMPLOYEES_EMPTY_PREFLIGHT_SQL =
  'SELECT COUNT(*) AS `total` FROM `clinic_employees`' as const;
export const CLINIC_MEMBERSHIP_ROLES_EMPTY_PREFLIGHT_SQL =
  'SELECT COUNT(*) AS `total` FROM `clinic_membership_roles`' as const;
export const CLINIC_MEMBERSHIPS_EMPTY_PREFLIGHT_SQL =
  'SELECT COUNT(*) AS `total` FROM `clinic_memberships`' as const;

export const CLINIC_MEMBERSHIPS_CREATE_SQL = [
  'CREATE TABLE `clinic_memberships` (',
  '  `id` int unsigned NOT NULL AUTO_INCREMENT,',
  '  `clinic_id` int unsigned NOT NULL,',
  '  `user_id` int unsigned NOT NULL,',
  '  `status` varchar(20) NOT NULL,',
  '  `authz_version` int unsigned NOT NULL DEFAULT 1,',
  '  `suspended_at` datetime(6) NULL,',
  '  `revoked_at` datetime(6) NULL,',
  '  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),',
  '  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),',
  '  PRIMARY KEY (`id`),',
  '  UNIQUE KEY `uq_clinic_memberships_clinic_user` (`clinic_id`, `user_id`),',
  '  UNIQUE KEY `uq_clinic_memberships_clinic_id_id` (`clinic_id`, `id`),',
  '  KEY `idx_clinic_memberships_user_id_status` (`user_id`, `status`),',
  '  CONSTRAINT `fk_clinic_memberships_clinic_id` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_clinic_memberships_user_id` FOREIGN KEY (`user_id`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  "  CONSTRAINT `chk_clinic_memberships_status` CHECK (`status` IN ('active', 'suspended', 'revoked')),",
  "  CONSTRAINT `chk_clinic_memberships_status_dates` CHECK ((`status` = 'active' AND `suspended_at` IS NULL AND `revoked_at` IS NULL) OR (`status` = 'suspended' AND `suspended_at` IS NOT NULL AND `revoked_at` IS NULL) OR (`status` = 'revoked' AND `revoked_at` IS NOT NULL)),",
  '  CONSTRAINT `chk_clinic_memberships_authz_version` CHECK (`authz_version` >= 1)',
  ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
].join('\n');

export const CLINIC_MEMBERSHIP_ROLES_CREATE_SQL = [
  'CREATE TABLE `clinic_membership_roles` (',
  '  `clinic_id` int unsigned NOT NULL,',
  '  `membership_id` int unsigned NOT NULL,',
  '  `clinic_role_id` int unsigned NOT NULL,',
  '  `status` varchar(20) NOT NULL,',
  '  `revoked_at` datetime(6) NULL,',
  '  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),',
  '  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),',
  '  PRIMARY KEY (`clinic_id`, `membership_id`, `clinic_role_id`),',
  '  KEY `idx_clinic_membership_roles_clinic_role_id` (`clinic_role_id`),',
  '  CONSTRAINT `fk_clinic_membership_roles_membership` FOREIGN KEY (`clinic_id`, `membership_id`) REFERENCES `clinic_memberships` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_clinic_membership_roles_clinic_role_id` FOREIGN KEY (`clinic_role_id`) REFERENCES `clinic_roles` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  "  CONSTRAINT `chk_clinic_membership_roles_status` CHECK (`status` IN ('active', 'revoked')),",
  "  CONSTRAINT `chk_clinic_membership_roles_revocation` CHECK ((`status` = 'active' AND `revoked_at` IS NULL) OR (`status` = 'revoked' AND `revoked_at` IS NOT NULL))",
  ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
].join('\n');

export const CLINIC_EMPLOYEES_CREATE_SQL = [
  'CREATE TABLE `clinic_employees` (',
  '  `id` int unsigned NOT NULL AUTO_INCREMENT,',
  '  `clinic_id` int unsigned NOT NULL,',
  '  `membership_id` int unsigned NULL,',
  '  `employee_code` varchar(64) NOT NULL,',
  '  `display_name` varchar(150) NOT NULL,',
  '  `status` varchar(20) NOT NULL,',
  '  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),',
  '  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),',
  '  PRIMARY KEY (`id`),',
  '  UNIQUE KEY `uq_clinic_employees_clinic_employee_code` (`clinic_id`, `employee_code`),',
  '  UNIQUE KEY `uq_clinic_employees_clinic_membership` (`clinic_id`, `membership_id`),',
  '  UNIQUE KEY `uq_clinic_employees_clinic_id_id` (`clinic_id`, `id`),',
  '  CONSTRAINT `fk_clinic_employees_clinic_id` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_clinic_employees_membership` FOREIGN KEY (`clinic_id`, `membership_id`) REFERENCES `clinic_memberships` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  "  CONSTRAINT `chk_clinic_employees_status` CHECK (`status` IN ('active', 'inactive'))",
  ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
].join('\n');

/** Orden de creación (respeta FKs); down usa el orden inverso. */
export const MEMBERSHIPS_AND_EMPLOYEES_CREATE_ORDER = [
  CLINIC_MEMBERSHIPS_CREATE_SQL,
  CLINIC_MEMBERSHIP_ROLES_CREATE_SQL,
  CLINIC_EMPLOYEES_CREATE_SQL,
] as const;

export const MEMBERSHIPS_AND_EMPLOYEES_EMPTY_PREFLIGHTS = [
  CLINIC_EMPLOYEES_EMPTY_PREFLIGHT_SQL,
  CLINIC_MEMBERSHIP_ROLES_EMPTY_PREFLIGHT_SQL,
  CLINIC_MEMBERSHIPS_EMPTY_PREFLIGHT_SQL,
] as const;

export const MEMBERSHIPS_AND_EMPLOYEES_DROP_ORDER = [
  'DROP TABLE `clinic_employees`',
  'DROP TABLE `clinic_membership_roles`',
  'DROP TABLE `clinic_memberships`',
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

export class MembershipsAndEmployees1800000000006 implements MigrationInterface {
  public readonly name = 'MembershipsAndEmployees1800000000006';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const existing = extractSingleCount(
      await queryRunner.query(MEMBERSHIPS_TABLES_EXIST_PREFLIGHT_SQL),
    );
    if (existing !== 0) {
      throw new Error(
        'Migración 1800000000006 (up) abortada antes de DDL: alguna tabla de membresías/empleados ya existe o el preflight es ilegible.',
      );
    }
    const dependencies = extractSingleCount(
      await queryRunner.query(MEMBERSHIPS_DEPENDENCIES_PREFLIGHT_SQL),
    );
    if (dependencies !== MEMBERSHIPS_DEPENDENCIES.length) {
      throw new Error(
        'Migración 1800000000006 (up) abortada antes de DDL: falta alguna dependencia (clinics, clinic_roles, usuarios) o el preflight es ilegible.',
      );
    }
    for (const sql of MEMBERSHIPS_AND_EMPLOYEES_CREATE_ORDER) {
      await queryRunner.query(sql);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const counts: Array<number | null> = [];
    for (const sql of MEMBERSHIPS_AND_EMPLOYEES_EMPTY_PREFLIGHTS) {
      counts.push(extractSingleCount(await queryRunner.query(sql)));
    }
    if (counts.some((count) => count !== 0)) {
      throw new Error(
        'Migración 1800000000006 (down) abortada antes de DDL: alguna tabla de membresías/empleados no está vacía o el preflight es ilegible.',
      );
    }
    for (const sql of MEMBERSHIPS_AND_EMPLOYEES_DROP_ORDER) {
      await queryRunner.query(sql);
    }
  }
}
