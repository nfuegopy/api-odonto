import type { MigrationInterface, QueryRunner } from 'typeorm';
import { tablesCountSql } from './1800000000009-ClinicPersonasPatientsProfessionals';

/**
 * OD-006 V3 — Migración 10: agenda (turnos), solo esquema.
 *
 * - Turno = paciente + profesional de la MISMA clínica (FKs compuestas).
 * - starts_at / ends_at en UTC (F1); la interfaz usa America/Asuncion.
 * - status ∈ scheduled|confirmed|cancelled|attended|no_show SIN default;
 *   cancelled_at coherente con `cancelled`.
 * - La NO superposición por profesional y por paciente la garantiza el servicio dentro
 *   de una transacción con bloqueo de la fila del profesional (y del paciente); MySQL no
 *   tiene restricciones de exclusión de intervalos. Índices para esa consulta.
 * - Depende de 09. Fuera del manifiesto M1 (regla B5 pendiente).
 */
export const APPOINTMENTS_STATUSES = [
  'scheduled',
  'confirmed',
  'cancelled',
  'attended',
  'no_show',
] as const;

export const TURNOS_CREATE_SQL = [
  'CREATE TABLE `turnos` (',
  '  `id` int unsigned NOT NULL AUTO_INCREMENT,',
  '  `clinic_id` int unsigned NOT NULL,',
  '  `paciente_id` int unsigned NOT NULL,',
  '  `profesional_id` int unsigned NOT NULL,',
  '  `starts_at` datetime(6) NOT NULL,',
  '  `ends_at` datetime(6) NOT NULL,',
  '  `status` varchar(20) NOT NULL,',
  '  `motivo` varchar(200) NULL,',
  '  `cancel_reason` varchar(200) NULL,',
  '  `cancelled_at` datetime(6) NULL,',
  '  `created_by` int unsigned NOT NULL,',
  '  `updated_by` int unsigned NULL,',
  '  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),',
  '  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),',
  '  PRIMARY KEY (`id`),',
  '  UNIQUE KEY `uq_turnos_clinic_id_id` (`clinic_id`, `id`),',
  '  KEY `idx_turnos_profesional_inicio` (`clinic_id`, `profesional_id`, `starts_at`),',
  '  KEY `idx_turnos_paciente_inicio` (`clinic_id`, `paciente_id`, `starts_at`),',
  '  KEY `idx_turnos_inicio` (`clinic_id`, `starts_at`),',
  '  CONSTRAINT `fk_turnos_clinic_id` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_turnos_paciente` FOREIGN KEY (`clinic_id`, `paciente_id`) REFERENCES `pacientes` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_turnos_profesional` FOREIGN KEY (`clinic_id`, `profesional_id`) REFERENCES `profesionales` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_turnos_created_by` FOREIGN KEY (`created_by`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_turnos_updated_by` FOREIGN KEY (`updated_by`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  "  CONSTRAINT `chk_turnos_status` CHECK (`status` IN ('scheduled', 'confirmed', 'cancelled', 'attended', 'no_show')),",
  '  CONSTRAINT `chk_turnos_intervalo` CHECK (`ends_at` > `starts_at`),',
  "  CONSTRAINT `chk_turnos_cancelacion` CHECK ((`status` = 'cancelled' AND `cancelled_at` IS NOT NULL) OR (`status` <> 'cancelled' AND `cancelled_at` IS NULL))",
  ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
].join('\n');

async function total(qr: QueryRunner, sql: string): Promise<number> {
  const rows = (await qr.query(sql)) as Array<{ total: number | string }>;
  return Number(rows[0]?.total ?? 0);
}

export class Appointments1800000000010 implements MigrationInterface {
  name = 'Appointments1800000000010';

  public async up(qr: QueryRunner): Promise<void> {
    if ((await total(qr, tablesCountSql(['turnos']))) !== 0)
      throw new Error('10: la tabla turnos ya existe; sin DDL.');
    if (
      (await total(
        qr,
        tablesCountSql(['pacientes', 'profesionales', 'usuarios']),
      )) !== 3
    )
      throw new Error('10: faltan dependencias (migración 09).');
    await qr.query(TURNOS_CREATE_SQL);
  }

  public async down(qr: QueryRunner): Promise<void> {
    if ((await total(qr, 'SELECT COUNT(*) AS `total` FROM `turnos`')) !== 0)
      throw new Error('10 down: turnos no está vacía; sin DDL.');
    await qr.query('DROP TABLE `turnos`');
  }
}
