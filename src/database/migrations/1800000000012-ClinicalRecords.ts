import type { MigrationInterface, QueryRunner } from 'typeorm';
import { tablesCountSql } from './1800000000009-ClinicPersonasPatientsProfessionals';

/**
 * OD-006 V4 — Migración 12: ficha clínica, etapa 1 (solo esquema).
 *
 * - `paciente_antecedentes`: antecedentes médicos relevantes para odontología, UNO por
 *   paciente (UNIQUE(clinic_id, paciente_id)). Condiciones de un catálogo fijo en JSON
 *   (CHECK JSON_VALID), alergias, medicación y otros antecedentes en texto.
 * - `consultas`: atención odontológica de un paciente por un profesional de la MISMA
 *   clínica, con turno opcional (UNIQUE(clinic_id, turno_id): una consulta por turno).
 *   Estado in_progress | completed | voided SIN default; completed_at / voided_at +
 *   void_reason coherentes con el estado (CHECK).
 * - Datos clínicos (nivel N5 del diseño): nunca en `clinic_personas`; FKs compuestas
 *   (clinic_id, …) RESTRICT; sin borrado físico (anulación con motivo).
 * - Depende de 09 y 10. Agregada al manifiesto por B5.
 */
export const V4_TABLES = ['paciente_antecedentes', 'consultas'] as const;

export const PACIENTE_ANTECEDENTES_CREATE_SQL = [
  'CREATE TABLE `paciente_antecedentes` (',
  '  `id` int unsigned NOT NULL AUTO_INCREMENT,',
  '  `clinic_id` int unsigned NOT NULL,',
  '  `paciente_id` int unsigned NOT NULL,',
  '  `condiciones` json NOT NULL,',
  '  `alergias` text NULL,',
  '  `medicacion` text NULL,',
  '  `otros` text NULL,',
  '  `updated_by` int unsigned NOT NULL,',
  '  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),',
  '  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),',
  '  PRIMARY KEY (`id`),',
  '  UNIQUE KEY `uq_paciente_antecedentes_clinic_id_id` (`clinic_id`, `id`),',
  '  UNIQUE KEY `uq_paciente_antecedentes_paciente` (`clinic_id`, `paciente_id`),',
  '  CONSTRAINT `fk_paciente_antecedentes_clinic_id` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_paciente_antecedentes_paciente` FOREIGN KEY (`clinic_id`, `paciente_id`) REFERENCES `pacientes` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_paciente_antecedentes_updated_by` FOREIGN KEY (`updated_by`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  "  CONSTRAINT `chk_paciente_antecedentes_condiciones` CHECK (JSON_VALID(`condiciones`) AND JSON_TYPE(`condiciones`) = 'ARRAY')",
  ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
].join('\n');

export const CONSULTAS_CREATE_SQL = [
  'CREATE TABLE `consultas` (',
  '  `id` int unsigned NOT NULL AUTO_INCREMENT,',
  '  `clinic_id` int unsigned NOT NULL,',
  '  `paciente_id` int unsigned NOT NULL,',
  '  `profesional_id` int unsigned NOT NULL,',
  '  `turno_id` int unsigned NULL,',
  '  `fecha_atencion` datetime(6) NOT NULL,',
  '  `motivo` varchar(300) NOT NULL,',
  '  `evolucion` text NULL,',
  '  `observaciones` text NULL,',
  '  `status` varchar(20) NOT NULL,',
  '  `completed_at` datetime(6) NULL,',
  '  `voided_at` datetime(6) NULL,',
  '  `void_reason` varchar(300) NULL,',
  '  `created_by` int unsigned NOT NULL,',
  '  `updated_by` int unsigned NULL,',
  '  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),',
  '  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),',
  '  PRIMARY KEY (`id`),',
  '  UNIQUE KEY `uq_consultas_clinic_id_id` (`clinic_id`, `id`),',
  '  UNIQUE KEY `uq_consultas_turno` (`clinic_id`, `turno_id`),',
  '  KEY `idx_consultas_paciente_fecha` (`clinic_id`, `paciente_id`, `fecha_atencion`),',
  '  KEY `idx_consultas_profesional_fecha` (`clinic_id`, `profesional_id`, `fecha_atencion`),',
  '  CONSTRAINT `fk_consultas_clinic_id` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_consultas_paciente` FOREIGN KEY (`clinic_id`, `paciente_id`) REFERENCES `pacientes` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_consultas_profesional` FOREIGN KEY (`clinic_id`, `profesional_id`) REFERENCES `profesionales` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_consultas_turno` FOREIGN KEY (`clinic_id`, `turno_id`) REFERENCES `turnos` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_consultas_created_by` FOREIGN KEY (`created_by`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_consultas_updated_by` FOREIGN KEY (`updated_by`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  "  CONSTRAINT `chk_consultas_status` CHECK (`status` IN ('in_progress', 'completed', 'voided')),",
  '  CONSTRAINT `chk_consultas_motivo` CHECK (CHAR_LENGTH(TRIM(`motivo`)) > 0),',
  "  CONSTRAINT `chk_consultas_estado_fechas` CHECK ((`status` = 'in_progress' AND `completed_at` IS NULL AND `voided_at` IS NULL) OR (`status` = 'completed' AND `completed_at` IS NOT NULL AND `voided_at` IS NULL) OR (`status` = 'voided' AND `voided_at` IS NOT NULL AND `void_reason` IS NOT NULL))",
  ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
].join('\n');

export const V4_CREATE_ORDER = [
  PACIENTE_ANTECEDENTES_CREATE_SQL,
  CONSULTAS_CREATE_SQL,
] as const;

async function total(qr: QueryRunner, sql: string): Promise<number> {
  const rows = (await qr.query(sql)) as Array<{ total: number | string }>;
  return Number(rows[0]?.total ?? 0);
}

export class ClinicalRecords1800000000012 implements MigrationInterface {
  name = 'ClinicalRecords1800000000012';

  public async up(qr: QueryRunner): Promise<void> {
    if ((await total(qr, tablesCountSql(V4_TABLES))) !== 0)
      throw new Error(
        '12: alguna tabla de la ficha clínica ya existe; sin DDL.',
      );
    if (
      (await total(
        qr,
        tablesCountSql(['pacientes', 'profesionales', 'turnos', 'usuarios']),
      )) !== 4
    )
      throw new Error('12: faltan dependencias (migraciones 09/10).');
    for (const sql of V4_CREATE_ORDER) await qr.query(sql);
  }

  public async down(qr: QueryRunner): Promise<void> {
    for (const t of [...V4_TABLES].reverse())
      if ((await total(qr, `SELECT COUNT(*) AS \`total\` FROM \`${t}\``)) !== 0)
        throw new Error(`12 down: la tabla ${t} no está vacía; sin DDL.`);
    for (const t of [...V4_TABLES].reverse())
      await qr.query(`DROP TABLE \`${t}\``);
  }
}
