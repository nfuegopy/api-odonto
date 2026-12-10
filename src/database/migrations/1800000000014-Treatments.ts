import type { MigrationInterface, QueryRunner } from 'typeorm';
import { tablesCountSql } from './1800000000009-ClinicPersonasPatientsProfessionals';

/**
 * OD-006 V6 — Migración 14: diagnósticos, planes de tratamiento, procedimientos y
 * presupuesto clínico (solo esquema; el catálogo de procedimientos se siembra aparte).
 *
 * - `procedure_catalog`: catálogo GLOBAL configurable (requiere pieza/superficie, precio
 *   de referencia en PYG, hallazgo que deja en el odontograma al realizarse).
 * - `diagnosticos`: por paciente, pieza/superficie opcional, hallazgo del odontograma
 *   opcional; estado active|resolved|voided.
 * - `planes_tratamiento`: plan + presupuesto (PYG enteros, descuento con motivo, total)
 *   con estado y versión vigente. NO es facturación: sin comprobantes ni cobros.
 * - `plan_items`: procedimientos del plan con etapa, orden, pieza/superficie, precio,
 *   cantidad, estado pending|scheduled|in_progress|done|cancelled, turno/consulta y
 *   registro del odontograma resultante.
 * - `plan_versiones`: instantánea INMUTABLE (JSON) del plan y presupuesto en cada cambio
 *   importante.
 * - FKs compuestas a la misma clínica. Depende de 09, 10, 12 y 13.
 */
export const V6_TABLES = [
  'procedure_catalog',
  'diagnosticos',
  'planes_tratamiento',
  'plan_items',
  'plan_versiones',
] as const;

const PIEZA_CHECK = (col: string) =>
  `(\`${col}\` IS NULL OR (\`${col}\` DIV 10 BETWEEN 1 AND 4 AND \`${col}\` MOD 10 BETWEEN 1 AND 8) OR (\`${col}\` DIV 10 BETWEEN 5 AND 8 AND \`${col}\` MOD 10 BETWEEN 1 AND 5))`;

export const PROCEDURE_CATALOG_CREATE_SQL = [
  'CREATE TABLE `procedure_catalog` (',
  '  `id` int unsigned NOT NULL AUTO_INCREMENT,',
  '  `code` varchar(40) NOT NULL,',
  '  `name` varchar(150) NOT NULL,',
  '  `requires` varchar(10) NOT NULL,',
  '  `default_price` bigint unsigned NOT NULL DEFAULT 0,',
  '  `result_finding_type_id` int unsigned NULL,',
  '  `active` tinyint(1) NOT NULL DEFAULT 1,',
  '  `sort_order` smallint unsigned NOT NULL DEFAULT 100,',
  '  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),',
  '  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),',
  '  PRIMARY KEY (`id`),',
  '  UNIQUE KEY `uq_procedure_catalog_code` (`code`),',
  '  CONSTRAINT `fk_procedure_catalog_result_finding` FOREIGN KEY (`result_finding_type_id`) REFERENCES `dental_finding_types` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  "  CONSTRAINT `chk_procedure_catalog_requires` CHECK (`requires` IN ('none', 'tooth', 'surface'))",
  ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
].join('\n');

export const DIAGNOSTICOS_CREATE_SQL = [
  'CREATE TABLE `diagnosticos` (',
  '  `id` int unsigned NOT NULL AUTO_INCREMENT,',
  '  `clinic_id` int unsigned NOT NULL,',
  '  `paciente_id` int unsigned NOT NULL,',
  '  `profesional_id` int unsigned NOT NULL,',
  '  `consulta_id` int unsigned NULL,',
  '  `odontograma_registro_id` int unsigned NULL,',
  '  `pieza` tinyint unsigned NULL,',
  '  `superficie` char(1) NULL,',
  '  `descripcion` varchar(300) NOT NULL,',
  '  `status` varchar(10) NOT NULL,',
  '  `status_reason` varchar(300) NULL,',
  '  `created_by` int unsigned NOT NULL,',
  '  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),',
  '  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),',
  '  PRIMARY KEY (`id`),',
  '  UNIQUE KEY `uq_diagnosticos_clinic_id_id` (`clinic_id`, `id`),',
  '  KEY `idx_diagnosticos_paciente` (`clinic_id`, `paciente_id`, `status`),',
  '  CONSTRAINT `fk_diagnosticos_clinic_id` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_diagnosticos_paciente` FOREIGN KEY (`clinic_id`, `paciente_id`) REFERENCES `pacientes` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_diagnosticos_profesional` FOREIGN KEY (`clinic_id`, `profesional_id`) REFERENCES `profesionales` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_diagnosticos_consulta` FOREIGN KEY (`clinic_id`, `consulta_id`) REFERENCES `consultas` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_diagnosticos_registro` FOREIGN KEY (`clinic_id`, `odontograma_registro_id`) REFERENCES `odontograma_registros` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_diagnosticos_created_by` FOREIGN KEY (`created_by`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  `  CONSTRAINT \`chk_diagnosticos_pieza\` CHECK ${PIEZA_CHECK('pieza')},`,
  "  CONSTRAINT `chk_diagnosticos_superficie` CHECK (`superficie` IS NULL OR (`pieza` IS NOT NULL AND `superficie` IN ('O', 'M', 'D', 'V', 'L'))),",
  "  CONSTRAINT `chk_diagnosticos_status` CHECK (`status` IN ('active', 'resolved', 'voided')),",
  "  CONSTRAINT `chk_diagnosticos_voided` CHECK (`status` <> 'voided' OR `status_reason` IS NOT NULL),",
  '  CONSTRAINT `chk_diagnosticos_descripcion` CHECK (CHAR_LENGTH(TRIM(`descripcion`)) > 0)',
  ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
].join('\n');

export const PLANES_CREATE_SQL = [
  'CREATE TABLE `planes_tratamiento` (',
  '  `id` int unsigned NOT NULL AUTO_INCREMENT,',
  '  `clinic_id` int unsigned NOT NULL,',
  '  `paciente_id` int unsigned NOT NULL,',
  '  `profesional_id` int unsigned NOT NULL,',
  '  `titulo` varchar(150) NOT NULL,',
  '  `observaciones` text NULL,',
  '  `status` varchar(12) NOT NULL,',
  '  `version` int unsigned NOT NULL DEFAULT 1,',
  "  `moneda` char(3) NOT NULL DEFAULT 'PYG',",
  '  `subtotal` bigint unsigned NOT NULL DEFAULT 0,',
  '  `descuento` bigint unsigned NOT NULL DEFAULT 0,',
  '  `descuento_motivo` varchar(300) NULL,',
  '  `total` bigint unsigned NOT NULL DEFAULT 0,',
  '  `decision_at` datetime(6) NULL,',
  '  `decision_nota` varchar(300) NULL,',
  '  `created_by` int unsigned NOT NULL,',
  '  `updated_by` int unsigned NULL,',
  '  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),',
  '  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),',
  '  PRIMARY KEY (`id`),',
  '  UNIQUE KEY `uq_planes_tratamiento_clinic_id_id` (`clinic_id`, `id`),',
  '  KEY `idx_planes_tratamiento_paciente` (`clinic_id`, `paciente_id`, `status`),',
  '  CONSTRAINT `fk_planes_tratamiento_clinic_id` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_planes_tratamiento_paciente` FOREIGN KEY (`clinic_id`, `paciente_id`) REFERENCES `pacientes` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_planes_tratamiento_profesional` FOREIGN KEY (`clinic_id`, `profesional_id`) REFERENCES `profesionales` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_planes_tratamiento_created_by` FOREIGN KEY (`created_by`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_planes_tratamiento_updated_by` FOREIGN KEY (`updated_by`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  "  CONSTRAINT `chk_planes_tratamiento_status` CHECK (`status` IN ('draft', 'proposed', 'accepted', 'rejected', 'in_progress', 'completed', 'cancelled')),",
  "  CONSTRAINT `chk_planes_tratamiento_moneda` CHECK (`moneda` = 'PYG'),",
  '  CONSTRAINT `chk_planes_tratamiento_total` CHECK (`descuento` <= `subtotal` AND `total` = `subtotal` - `descuento`),',
  '  CONSTRAINT `chk_planes_tratamiento_descuento` CHECK (`descuento` = 0 OR `descuento_motivo` IS NOT NULL),',
  '  CONSTRAINT `chk_planes_tratamiento_titulo` CHECK (CHAR_LENGTH(TRIM(`titulo`)) > 0)',
  ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
].join('\n');

export const PLAN_ITEMS_CREATE_SQL = [
  'CREATE TABLE `plan_items` (',
  '  `id` int unsigned NOT NULL AUTO_INCREMENT,',
  '  `clinic_id` int unsigned NOT NULL,',
  '  `plan_id` int unsigned NOT NULL,',
  '  `procedure_id` int unsigned NOT NULL,',
  '  `diagnostico_id` int unsigned NULL,',
  '  `etapa` tinyint unsigned NOT NULL DEFAULT 1,',
  '  `orden` smallint unsigned NOT NULL DEFAULT 1,',
  '  `pieza` tinyint unsigned NULL,',
  '  `superficie` char(1) NULL,',
  '  `precio_unitario` bigint unsigned NOT NULL,',
  '  `cantidad` smallint unsigned NOT NULL DEFAULT 1,',
  '  `subtotal` bigint unsigned NOT NULL,',
  '  `status` varchar(12) NOT NULL,',
  '  `fecha_prevista` date NULL,',
  '  `turno_id` int unsigned NULL,',
  '  `consulta_id` int unsigned NULL,',
  '  `profesional_id` int unsigned NULL,',
  '  `realizado_at` datetime(6) NULL,',
  '  `odontograma_registro_id` int unsigned NULL,',
  '  `notas` text NULL,',
  '  `cancel_reason` varchar(300) NULL,',
  '  `created_by` int unsigned NOT NULL,',
  '  `updated_by` int unsigned NULL,',
  '  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),',
  '  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),',
  '  PRIMARY KEY (`id`),',
  '  UNIQUE KEY `uq_plan_items_clinic_id_id` (`clinic_id`, `id`),',
  '  KEY `idx_plan_items_plan` (`clinic_id`, `plan_id`, `etapa`, `orden`),',
  '  KEY `idx_plan_items_procedure` (`procedure_id`),',
  '  CONSTRAINT `fk_plan_items_clinic_id` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_plan_items_plan` FOREIGN KEY (`clinic_id`, `plan_id`) REFERENCES `planes_tratamiento` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_plan_items_procedure` FOREIGN KEY (`procedure_id`) REFERENCES `procedure_catalog` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_plan_items_diagnostico` FOREIGN KEY (`clinic_id`, `diagnostico_id`) REFERENCES `diagnosticos` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_plan_items_turno` FOREIGN KEY (`clinic_id`, `turno_id`) REFERENCES `turnos` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_plan_items_consulta` FOREIGN KEY (`clinic_id`, `consulta_id`) REFERENCES `consultas` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_plan_items_profesional` FOREIGN KEY (`clinic_id`, `profesional_id`) REFERENCES `profesionales` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_plan_items_registro` FOREIGN KEY (`clinic_id`, `odontograma_registro_id`) REFERENCES `odontograma_registros` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_plan_items_created_by` FOREIGN KEY (`created_by`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_plan_items_updated_by` FOREIGN KEY (`updated_by`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  `  CONSTRAINT \`chk_plan_items_pieza\` CHECK ${PIEZA_CHECK('pieza')},`,
  "  CONSTRAINT `chk_plan_items_superficie` CHECK (`superficie` IS NULL OR (`pieza` IS NOT NULL AND `superficie` IN ('O', 'M', 'D', 'V', 'L'))),",
  "  CONSTRAINT `chk_plan_items_status` CHECK (`status` IN ('pending', 'scheduled', 'in_progress', 'done', 'cancelled')),",
  '  CONSTRAINT `chk_plan_items_cantidad` CHECK (`cantidad` >= 1),',
  '  CONSTRAINT `chk_plan_items_subtotal` CHECK (`subtotal` = `precio_unitario` * `cantidad`),',
  "  CONSTRAINT `chk_plan_items_realizado` CHECK ((`status` = 'done' AND `realizado_at` IS NOT NULL AND `profesional_id` IS NOT NULL) OR (`status` <> 'done' AND `realizado_at` IS NULL)),",
  "  CONSTRAINT `chk_plan_items_cancelado` CHECK (`status` <> 'cancelled' OR `cancel_reason` IS NOT NULL)",
  ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
].join('\n');

export const PLAN_VERSIONES_CREATE_SQL = [
  'CREATE TABLE `plan_versiones` (',
  '  `id` int unsigned NOT NULL AUTO_INCREMENT,',
  '  `clinic_id` int unsigned NOT NULL,',
  '  `plan_id` int unsigned NOT NULL,',
  '  `version` int unsigned NOT NULL,',
  '  `evento` varchar(20) NOT NULL,',
  '  `motivo` varchar(300) NULL,',
  '  `snapshot` json NOT NULL,',
  '  `total` bigint unsigned NOT NULL,',
  '  `created_by` int unsigned NOT NULL,',
  '  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),',
  '  PRIMARY KEY (`id`),',
  '  UNIQUE KEY `uq_plan_versiones_clinic_id_id` (`clinic_id`, `id`),',
  '  UNIQUE KEY `uq_plan_versiones_plan_version` (`clinic_id`, `plan_id`, `version`),',
  '  CONSTRAINT `fk_plan_versiones_clinic_id` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_plan_versiones_plan` FOREIGN KEY (`clinic_id`, `plan_id`) REFERENCES `planes_tratamiento` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_plan_versiones_created_by` FOREIGN KEY (`created_by`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  "  CONSTRAINT `chk_plan_versiones_evento` CHECK (`evento` IN ('proposed', 'accepted', 'rejected', 'modified', 'cancelled', 'completed')),",
  '  CONSTRAINT `chk_plan_versiones_snapshot` CHECK (JSON_VALID(`snapshot`))',
  ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
].join('\n');

export const V6_CREATE_ORDER = [
  PROCEDURE_CATALOG_CREATE_SQL,
  DIAGNOSTICOS_CREATE_SQL,
  PLANES_CREATE_SQL,
  PLAN_ITEMS_CREATE_SQL,
  PLAN_VERSIONES_CREATE_SQL,
] as const;

async function total(qr: QueryRunner, sql: string): Promise<number> {
  const rows = (await qr.query(sql)) as Array<{ total: number | string }>;
  return Number(rows[0]?.total ?? 0);
}

export class Treatments1800000000014 implements MigrationInterface {
  name = 'Treatments1800000000014';

  public async up(qr: QueryRunner): Promise<void> {
    if ((await total(qr, tablesCountSql(V6_TABLES))) !== 0)
      throw new Error('14: alguna tabla de tratamientos ya existe; sin DDL.');
    if (
      (await total(
        qr,
        tablesCountSql([
          'odontograma_registros',
          'dental_finding_types',
          'consultas',
          'turnos',
        ]),
      )) !== 4
    )
      throw new Error('14: faltan dependencias (migraciones 10, 12 y 13).');
    for (const sql of V6_CREATE_ORDER) await qr.query(sql);
  }

  public async down(qr: QueryRunner): Promise<void> {
    for (const t of [...V6_TABLES].reverse())
      if ((await total(qr, `SELECT COUNT(*) AS \`total\` FROM \`${t}\``)) !== 0)
        throw new Error(`14 down: la tabla ${t} no está vacía; sin DDL.`);
    for (const t of [...V6_TABLES].reverse())
      await qr.query(`DROP TABLE \`${t}\``);
  }
}
