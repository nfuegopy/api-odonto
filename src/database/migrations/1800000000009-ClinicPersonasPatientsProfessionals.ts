import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * OD-006 V2 — Migración 09: Persona de clínica, pacientes y profesionales (solo esquema).
 *
 * Decisión del propietario (09/12/2026): Persona POR CLÍNICA en una tabla propia; la
 * tabla global `personas` NO se modifica ni se convierte en tabla clínica (reemplaza la
 * opción E1 del diseño). Resto del diseño aplicado: docs/DISENO_NUCLEO_PERSONA_ODONTOLOGIA.md.
 *
 * - `clinic_personas`: identidad civil dentro de UNA clínica (clinic_id NOT NULL).
 *   Sin datos clínicos (RN-02, AC-P09). Documento opcional (RN-03) con tipo fijo; un
 *   mismo (tipo, número) no se repite en la clínica (AC-P02); entre clínicas sí (AC-P01).
 *   UNIQUE(clinic_id, id): destino de todas las FKs compuestas (AP-01, AC-P10).
 * - `pacientes`: rol paciente de una persona en su clínica (1:0..1). Número de ficha
 *   único por clínica; responsable legal opcional de la MISMA clínica. Sin cuenta.
 * - `profesionales`: rol profesional (1:0..1) con matrícula y especialidad separadas de
 *   la persona; membership_id opcional (cuenta de acceso) de la MISMA clínica.
 * - Una persona puede ser paciente y profesional a la vez (AC-P03).
 * - status active|inactive SIN default (R-L3-15). FKs RESTRICT/RESTRICT.
 * - Sin INSERT/UPDATE/DELETE: se carga desde cero por la aplicación.
 * - Preflight: aborta si alguna tabla ya existe o falta una dependencia. down solo
 *   con las tres tablas vacías, sin FOREIGN_KEY_CHECKS=0.
 * - El DDL de MySQL hace commits implícitos (R-L3-14).
 * - Fuera del manifiesto M1 (regla B5 pendiente): no está en baseline.registry.ts.
 */
export const V2_TABLES = [
  'clinic_personas',
  'pacientes',
  'profesionales',
] as const;
export const V2_DEPENDENCIES = [
  'clinics',
  'clinic_memberships',
  'usuarios',
] as const;

export const DOCUMENT_TYPES = [
  'ci',
  'pasaporte',
  'extranjero',
  'otro',
] as const;

export const CLINIC_PERSONAS_CREATE_SQL = [
  'CREATE TABLE `clinic_personas` (',
  '  `id` int unsigned NOT NULL AUTO_INCREMENT,',
  '  `clinic_id` int unsigned NOT NULL,',
  '  `nombre` varchar(100) NOT NULL,',
  '  `apellido` varchar(100) NOT NULL,',
  '  `documento_tipo` varchar(20) NULL,',
  '  `documento_numero` varchar(50) NULL,',
  '  `fecha_nacimiento` date NULL,',
  '  `telefono` varchar(30) NULL,',
  '  `email` varchar(255) NULL,',
  '  `direccion` varchar(255) NULL,',
  '  `ciudad` varchar(100) NULL,',
  '  `status` varchar(20) NOT NULL,',
  '  `created_by` int unsigned NOT NULL,',
  '  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),',
  '  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),',
  '  PRIMARY KEY (`id`),',
  '  UNIQUE KEY `uq_clinic_personas_clinic_id_id` (`clinic_id`, `id`),',
  '  UNIQUE KEY `uq_clinic_personas_documento` (`clinic_id`, `documento_tipo`, `documento_numero`),',
  '  KEY `idx_clinic_personas_nombre` (`clinic_id`, `apellido`, `nombre`),',
  '  KEY `idx_clinic_personas_documento_numero` (`clinic_id`, `documento_numero`),',
  '  CONSTRAINT `fk_clinic_personas_clinic_id` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_clinic_personas_created_by` FOREIGN KEY (`created_by`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  "  CONSTRAINT `chk_clinic_personas_status` CHECK (`status` IN ('active', 'inactive')),",
  "  CONSTRAINT `chk_clinic_personas_documento_tipo` CHECK (`documento_tipo` IS NULL OR `documento_tipo` IN ('ci', 'pasaporte', 'extranjero', 'otro')),",
  '  CONSTRAINT `chk_clinic_personas_documento_par` CHECK ((`documento_tipo` IS NULL AND `documento_numero` IS NULL) OR (`documento_tipo` IS NOT NULL AND `documento_numero` IS NOT NULL)),',
  '  CONSTRAINT `chk_clinic_personas_nombre` CHECK (CHAR_LENGTH(TRIM(`nombre`)) > 0 AND CHAR_LENGTH(TRIM(`apellido`)) > 0)',
  ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
].join('\n');

export const PACIENTES_CREATE_SQL = [
  'CREATE TABLE `pacientes` (',
  '  `id` int unsigned NOT NULL AUTO_INCREMENT,',
  '  `clinic_id` int unsigned NOT NULL,',
  '  `persona_id` int unsigned NOT NULL,',
  '  `numero_ficha` int unsigned NOT NULL,',
  '  `status` varchar(20) NOT NULL,',
  '  `responsable_persona_id` int unsigned NULL,',
  '  `responsable_relacion` varchar(40) NULL,',
  '  `created_by` int unsigned NOT NULL,',
  '  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),',
  '  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),',
  '  PRIMARY KEY (`id`),',
  '  UNIQUE KEY `uq_pacientes_clinic_id_id` (`clinic_id`, `id`),',
  '  UNIQUE KEY `uq_pacientes_clinic_persona` (`clinic_id`, `persona_id`),',
  '  UNIQUE KEY `uq_pacientes_clinic_ficha` (`clinic_id`, `numero_ficha`),',
  '  KEY `idx_pacientes_responsable` (`clinic_id`, `responsable_persona_id`),',
  '  CONSTRAINT `fk_pacientes_clinic_id` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_pacientes_persona` FOREIGN KEY (`clinic_id`, `persona_id`) REFERENCES `clinic_personas` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_pacientes_responsable` FOREIGN KEY (`clinic_id`, `responsable_persona_id`) REFERENCES `clinic_personas` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_pacientes_created_by` FOREIGN KEY (`created_by`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  "  CONSTRAINT `chk_pacientes_status` CHECK (`status` IN ('active', 'inactive')),",
  '  CONSTRAINT `chk_pacientes_ficha` CHECK (`numero_ficha` >= 1),',
  '  CONSTRAINT `chk_pacientes_responsable_distinto` CHECK (`responsable_persona_id` IS NULL OR `responsable_persona_id` <> `persona_id`),',
  '  CONSTRAINT `chk_pacientes_responsable_relacion` CHECK ((`responsable_persona_id` IS NULL AND `responsable_relacion` IS NULL) OR (`responsable_persona_id` IS NOT NULL AND `responsable_relacion` IS NOT NULL))',
  ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
].join('\n');

export const PROFESIONALES_CREATE_SQL = [
  'CREATE TABLE `profesionales` (',
  '  `id` int unsigned NOT NULL AUTO_INCREMENT,',
  '  `clinic_id` int unsigned NOT NULL,',
  '  `persona_id` int unsigned NOT NULL,',
  '  `matricula` varchar(50) NULL,',
  '  `especialidad` varchar(60) NOT NULL,',
  '  `membership_id` int unsigned NULL,',
  '  `status` varchar(20) NOT NULL,',
  '  `created_by` int unsigned NOT NULL,',
  '  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),',
  '  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),',
  '  PRIMARY KEY (`id`),',
  '  UNIQUE KEY `uq_profesionales_clinic_id_id` (`clinic_id`, `id`),',
  '  UNIQUE KEY `uq_profesionales_clinic_persona` (`clinic_id`, `persona_id`),',
  '  UNIQUE KEY `uq_profesionales_clinic_matricula` (`clinic_id`, `matricula`),',
  '  UNIQUE KEY `uq_profesionales_clinic_membership` (`clinic_id`, `membership_id`),',
  '  CONSTRAINT `fk_profesionales_clinic_id` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_profesionales_persona` FOREIGN KEY (`clinic_id`, `persona_id`) REFERENCES `clinic_personas` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_profesionales_membership` FOREIGN KEY (`clinic_id`, `membership_id`) REFERENCES `clinic_memberships` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_profesionales_created_by` FOREIGN KEY (`created_by`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  "  CONSTRAINT `chk_profesionales_status` CHECK (`status` IN ('active', 'inactive')),",
  '  CONSTRAINT `chk_profesionales_especialidad` CHECK (CHAR_LENGTH(TRIM(`especialidad`)) > 0)',
  ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
].join('\n');

export const V2_CREATE_ORDER = [
  CLINIC_PERSONAS_CREATE_SQL,
  PACIENTES_CREATE_SQL,
  PROFESIONALES_CREATE_SQL,
] as const;

const inList = (names: readonly string[]) =>
  names.map((n) => `'${n}'`).join(', ');

export const tablesCountSql = (names: readonly string[]) =>
  `SELECT COUNT(*) AS \`total\` FROM \`information_schema\`.\`tables\` WHERE \`table_schema\` = DATABASE() AND \`table_name\` IN (${inList(names)})`;

async function count(qr: QueryRunner, sql: string): Promise<number> {
  const rows = (await qr.query(sql)) as Array<{ total: number | string }>;
  return Number(rows[0]?.total ?? 0);
}

export class ClinicPersonasPatientsProfessionals1800000000009 implements MigrationInterface {
  name = 'ClinicPersonasPatientsProfessionals1800000000009';

  public async up(qr: QueryRunner): Promise<void> {
    if ((await count(qr, tablesCountSql(V2_TABLES))) !== 0)
      throw new Error('09: alguna tabla de la vertical 2 ya existe; sin DDL.');
    if (
      (await count(qr, tablesCountSql(V2_DEPENDENCIES))) !==
      V2_DEPENDENCIES.length
    )
      throw new Error(
        '09: faltan dependencias (clinics, clinic_memberships, usuarios).',
      );
    for (const sql of V2_CREATE_ORDER) await qr.query(sql);
  }

  public async down(qr: QueryRunner): Promise<void> {
    for (const t of [...V2_TABLES].reverse()) {
      if ((await count(qr, `SELECT COUNT(*) AS \`total\` FROM \`${t}\``)) !== 0)
        throw new Error(`09 down: la tabla ${t} no está vacía; sin DDL.`);
    }
    for (const t of [...V2_TABLES].reverse())
      await qr.query(`DROP TABLE \`${t}\``);
  }
}
