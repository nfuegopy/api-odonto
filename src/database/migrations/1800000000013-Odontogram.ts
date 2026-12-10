import type { MigrationInterface, QueryRunner } from 'typeorm';
import { tablesCountSql } from './1800000000009-ClinicPersonasPatientsProfessionals';

/**
 * OD-006 V5 — Migración 13: odontograma (solo esquema; el catálogo se siembra aparte).
 *
 * - `dental_finding_types`: catálogo GLOBAL y extensible de hallazgos/condiciones
 *   (código único, alcance pieza|superficie|ambos, categoría, color, ausencia).
 * - `odontogramas`: uno por paciente (UNIQUE(clinic_id, paciente_id)): dentición
 *   permanente|temporal|mixta. Su fila es el ancla de bloqueo de cada transacción.
 * - `odontograma_registros`: historial APPEND-ONLY por pieza FDI y superficie opcional
 *   (O, M, D, V, L). Nunca se sobrescribe: un hallazgo deja de estar vigente marcándose
 *   `superseded` (reemplazado por otro) o `corrected` (error, con motivo y autor).
 *   Profesional responsable y consulta opcional de la MISMA clínica (FKs compuestas).
 * - Datos clínicos (N5). Depende de 09, 10 y 12. Agregada al manifiesto por B5.
 */
export const V5_TABLES = [
  'dental_finding_types',
  'odontogramas',
  'odontograma_registros',
] as const;

export const DENTAL_FINDING_TYPES_CREATE_SQL = [
  'CREATE TABLE `dental_finding_types` (',
  '  `id` int unsigned NOT NULL AUTO_INCREMENT,',
  '  `code` varchar(40) NOT NULL,',
  '  `name` varchar(100) NOT NULL,',
  '  `applies_to` varchar(10) NOT NULL,',
  '  `category` varchar(20) NOT NULL,',
  '  `color` char(7) NOT NULL,',
  '  `is_absence` tinyint(1) NOT NULL DEFAULT 0,',
  '  `active` tinyint(1) NOT NULL DEFAULT 1,',
  '  `sort_order` smallint unsigned NOT NULL DEFAULT 100,',
  '  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),',
  '  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),',
  '  PRIMARY KEY (`id`),',
  '  UNIQUE KEY `uq_dental_finding_types_code` (`code`),',
  "  CONSTRAINT `chk_dental_finding_types_applies` CHECK (`applies_to` IN ('tooth', 'surface', 'both')),",
  "  CONSTRAINT `chk_dental_finding_types_category` CHECK (`category` IN ('condition', 'restoration', 'absence', 'prosthesis', 'other')),",
  "  CONSTRAINT `chk_dental_finding_types_color` CHECK (`color` REGEXP '^#[0-9A-Fa-f]{6}$')",
  ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
].join('\n');

export const ODONTOGRAMAS_CREATE_SQL = [
  'CREATE TABLE `odontogramas` (',
  '  `id` int unsigned NOT NULL AUTO_INCREMENT,',
  '  `clinic_id` int unsigned NOT NULL,',
  '  `paciente_id` int unsigned NOT NULL,',
  '  `denticion` varchar(12) NOT NULL,',
  '  `updated_by` int unsigned NOT NULL,',
  '  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),',
  '  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),',
  '  PRIMARY KEY (`id`),',
  '  UNIQUE KEY `uq_odontogramas_clinic_id_id` (`clinic_id`, `id`),',
  '  UNIQUE KEY `uq_odontogramas_paciente` (`clinic_id`, `paciente_id`),',
  '  CONSTRAINT `fk_odontogramas_clinic_id` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_odontogramas_paciente` FOREIGN KEY (`clinic_id`, `paciente_id`) REFERENCES `pacientes` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_odontogramas_updated_by` FOREIGN KEY (`updated_by`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  "  CONSTRAINT `chk_odontogramas_denticion` CHECK (`denticion` IN ('permanente', 'temporal', 'mixta'))",
  ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
].join('\n');

export const ODONTOGRAMA_REGISTROS_CREATE_SQL = [
  'CREATE TABLE `odontograma_registros` (',
  '  `id` int unsigned NOT NULL AUTO_INCREMENT,',
  '  `clinic_id` int unsigned NOT NULL,',
  '  `paciente_id` int unsigned NOT NULL,',
  '  `pieza` tinyint unsigned NOT NULL,',
  '  `superficie` char(1) NULL,',
  '  `finding_type_id` int unsigned NOT NULL,',
  '  `estado` varchar(12) NOT NULL,',
  '  `nota` varchar(500) NULL,',
  '  `profesional_id` int unsigned NOT NULL,',
  '  `consulta_id` int unsigned NULL,',
  '  `registrado_at` datetime(6) NOT NULL,',
  '  `superseded_by_id` int unsigned NULL,',
  '  `cerrado_at` datetime(6) NULL,',
  '  `cerrado_by` int unsigned NULL,',
  '  `motivo_cierre` varchar(300) NULL,',
  '  `created_by` int unsigned NOT NULL,',
  '  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),',
  '  PRIMARY KEY (`id`),',
  '  UNIQUE KEY `uq_odontograma_registros_clinic_id_id` (`clinic_id`, `id`),',
  '  KEY `idx_odontograma_registros_paciente_pieza` (`clinic_id`, `paciente_id`, `pieza`, `estado`),',
  '  KEY `idx_odontograma_registros_finding` (`finding_type_id`),',
  '  CONSTRAINT `fk_odontograma_registros_clinic_id` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_odontograma_registros_paciente` FOREIGN KEY (`clinic_id`, `paciente_id`) REFERENCES `pacientes` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_odontograma_registros_finding` FOREIGN KEY (`finding_type_id`) REFERENCES `dental_finding_types` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_odontograma_registros_profesional` FOREIGN KEY (`clinic_id`, `profesional_id`) REFERENCES `profesionales` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_odontograma_registros_consulta` FOREIGN KEY (`clinic_id`, `consulta_id`) REFERENCES `consultas` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_odontograma_registros_superseded` FOREIGN KEY (`clinic_id`, `superseded_by_id`) REFERENCES `odontograma_registros` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_odontograma_registros_created_by` FOREIGN KEY (`created_by`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_odontograma_registros_cerrado_by` FOREIGN KEY (`cerrado_by`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  // FDI: permanentes 11-18, 21-28, 31-38, 41-48; temporales 51-55, 61-65, 71-75, 81-85.
  '  CONSTRAINT `chk_odontograma_registros_pieza` CHECK ((`pieza` DIV 10 BETWEEN 1 AND 4 AND `pieza` MOD 10 BETWEEN 1 AND 8) OR (`pieza` DIV 10 BETWEEN 5 AND 8 AND `pieza` MOD 10 BETWEEN 1 AND 5)),',
  "  CONSTRAINT `chk_odontograma_registros_superficie` CHECK (`superficie` IS NULL OR `superficie` IN ('O', 'M', 'D', 'V', 'L')),",
  "  CONSTRAINT `chk_odontograma_registros_estado` CHECK (`estado` IN ('active', 'superseded', 'corrected')),",
  "  CONSTRAINT `chk_odontograma_registros_cierre` CHECK ((`estado` = 'active' AND `cerrado_at` IS NULL AND `superseded_by_id` IS NULL) OR (`estado` = 'superseded' AND `cerrado_at` IS NOT NULL) OR (`estado` = 'corrected' AND `cerrado_at` IS NOT NULL AND `motivo_cierre` IS NOT NULL))",
  ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
].join('\n');

export const V5_CREATE_ORDER = [
  DENTAL_FINDING_TYPES_CREATE_SQL,
  ODONTOGRAMAS_CREATE_SQL,
  ODONTOGRAMA_REGISTROS_CREATE_SQL,
] as const;

async function total(qr: QueryRunner, sql: string): Promise<number> {
  const rows = (await qr.query(sql)) as Array<{ total: number | string }>;
  return Number(rows[0]?.total ?? 0);
}

export class Odontogram1800000000013 implements MigrationInterface {
  name = 'Odontogram1800000000013';

  public async up(qr: QueryRunner): Promise<void> {
    if ((await total(qr, tablesCountSql(V5_TABLES))) !== 0)
      throw new Error('13: alguna tabla del odontograma ya existe; sin DDL.');
    if (
      (await total(
        qr,
        tablesCountSql(['pacientes', 'profesionales', 'consultas', 'usuarios']),
      )) !== 4
    )
      throw new Error('13: faltan dependencias (migraciones 09 y 12).');
    for (const sql of V5_CREATE_ORDER) await qr.query(sql);
  }

  public async down(qr: QueryRunner): Promise<void> {
    for (const t of [...V5_TABLES].reverse())
      if ((await total(qr, `SELECT COUNT(*) AS \`total\` FROM \`${t}\``)) !== 0)
        throw new Error(`13 down: la tabla ${t} no está vacía; sin DDL.`);
    for (const t of [...V5_TABLES].reverse())
      await qr.query(`DROP TABLE \`${t}\``);
  }
}
