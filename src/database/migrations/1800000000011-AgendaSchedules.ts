import type { MigrationInterface, QueryRunner } from 'typeorm';
import { tablesCountSql } from './1800000000009-ClinicPersonasPatientsProfessionals';

/**
 * OD-006 V3b — Migración 11: horarios de atención y configuración de agenda (solo esquema).
 *
 * - `clinic_agenda_settings`: una fila por clínica (PK clinic_id): duración
 *   predeterminada de consulta, paso de la grilla de horarios y desplazamiento UTC fijo
 *   de la clínica (Paraguay: -180, sin horario de verano desde 2024; se guarda por
 *   clínica porque la base de zonas de Node todavía aplica el horario de verano viejo).
 * - `profesional_horarios`: bloques semanales por profesional (dia_semana ISO 1=lunes
 *   … 7=domingo, hora local de la clínica). Varios bloques por día (mañana/tarde); la no
 *   superposición entre bloques la valida el servicio. FK compuesta al profesional de la
 *   MISMA clínica.
 * - Sin INSERT: sin fila de configuración rige el valor por defecto del servicio; un
 *   profesional sin bloques no tiene restricción horaria.
 * - Depende de 09. Agregada al manifiesto por B5.
 */
export const V3B_TABLES = [
  'clinic_agenda_settings',
  'profesional_horarios',
] as const;

export const CLINIC_AGENDA_SETTINGS_CREATE_SQL = [
  'CREATE TABLE `clinic_agenda_settings` (',
  '  `clinic_id` int unsigned NOT NULL,',
  '  `default_duration_min` smallint unsigned NOT NULL,',
  '  `slot_step_min` smallint unsigned NOT NULL,',
  '  `utc_offset_min` smallint NOT NULL,',
  '  `updated_by` int unsigned NULL,',
  '  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),',
  '  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),',
  '  PRIMARY KEY (`clinic_id`),',
  '  CONSTRAINT `fk_clinic_agenda_settings_clinic_id` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_clinic_agenda_settings_updated_by` FOREIGN KEY (`updated_by`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `chk_clinic_agenda_settings_duration` CHECK (`default_duration_min` BETWEEN 5 AND 480),',
  '  CONSTRAINT `chk_clinic_agenda_settings_step` CHECK (`slot_step_min` IN (5, 10, 15, 20, 30, 60)),',
  '  CONSTRAINT `chk_clinic_agenda_settings_offset` CHECK (`utc_offset_min` BETWEEN -720 AND 840)',
  ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
].join('\n');

export const PROFESIONAL_HORARIOS_CREATE_SQL = [
  'CREATE TABLE `profesional_horarios` (',
  '  `id` int unsigned NOT NULL AUTO_INCREMENT,',
  '  `clinic_id` int unsigned NOT NULL,',
  '  `profesional_id` int unsigned NOT NULL,',
  '  `dia_semana` tinyint unsigned NOT NULL,',
  '  `hora_inicio` time NOT NULL,',
  '  `hora_fin` time NOT NULL,',
  '  `created_by` int unsigned NOT NULL,',
  '  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),',
  '  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),',
  '  PRIMARY KEY (`id`),',
  '  UNIQUE KEY `uq_profesional_horarios_clinic_id_id` (`clinic_id`, `id`),',
  '  KEY `idx_profesional_horarios_profesional_dia` (`clinic_id`, `profesional_id`, `dia_semana`),',
  '  CONSTRAINT `fk_profesional_horarios_clinic_id` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_profesional_horarios_profesional` FOREIGN KEY (`clinic_id`, `profesional_id`) REFERENCES `profesionales` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_profesional_horarios_created_by` FOREIGN KEY (`created_by`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `chk_profesional_horarios_dia` CHECK (`dia_semana` BETWEEN 1 AND 7),',
  '  CONSTRAINT `chk_profesional_horarios_intervalo` CHECK (`hora_fin` > `hora_inicio`)',
  ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
].join('\n');

export const V3B_CREATE_ORDER = [
  CLINIC_AGENDA_SETTINGS_CREATE_SQL,
  PROFESIONAL_HORARIOS_CREATE_SQL,
] as const;

async function total(qr: QueryRunner, sql: string): Promise<number> {
  const rows = (await qr.query(sql)) as Array<{ total: number | string }>;
  return Number(rows[0]?.total ?? 0);
}

export class AgendaSchedules1800000000011 implements MigrationInterface {
  name = 'AgendaSchedules1800000000011';

  public async up(qr: QueryRunner): Promise<void> {
    if ((await total(qr, tablesCountSql(V3B_TABLES))) !== 0)
      throw new Error('11: alguna tabla de horarios ya existe; sin DDL.');
    if (
      (await total(
        qr,
        tablesCountSql(['clinics', 'profesionales', 'usuarios']),
      )) !== 3
    )
      throw new Error('11: faltan dependencias (migración 09).');
    for (const sql of V3B_CREATE_ORDER) await qr.query(sql);
  }

  public async down(qr: QueryRunner): Promise<void> {
    for (const t of [...V3B_TABLES].reverse())
      if ((await total(qr, `SELECT COUNT(*) AS \`total\` FROM \`${t}\``)) !== 0)
        throw new Error(`11 down: la tabla ${t} no está vacía; sin DDL.`);
    for (const t of [...V3B_TABLES].reverse())
      await qr.query(`DROP TABLE \`${t}\``);
  }
}
