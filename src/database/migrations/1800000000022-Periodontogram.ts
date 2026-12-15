import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migración 22: Periodontograma, independiente del Odontograma.
 *
 * - `periodontogramas`: una fila por evaluación (historial). Borrador → finalizada → anulada.
 * - `periodontograma_piezas`: estado, movilidad y furcación por pieza FDI permanente.
 * - `periodontograma_sitios`: seis sitios por pieza. NULL = no registrado; 0 = medido.
 *   El nivel de inserción clínica se calcula al leer; nunca se guarda.
 * - Dos permisos propios. Se otorgan SOLO al rol de base `dentist` y solo si hoy conserva
 *   el permiso equivalente de ficha clínica: no repone lo que la plataforma haya quitado.
 * - Dos entradas de menú del área Odontología.
 * - Aditiva, idempotente y autocontenida. No modifica tablas del Odontograma.
 */
export const PERIODONTOGRAM_TABLES = [
  'periodontogramas',
  'periodontograma_piezas',
  'periodontograma_sitios',
] as const;

const TABLE_OPTIONS =
  'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
const RESTRICT = 'ON DELETE RESTRICT ON UPDATE RESTRICT';

export const PERIODONTOGRAM_CREATE_ORDER = [
  `CREATE TABLE IF NOT EXISTS periodontogramas (
    id int unsigned NOT NULL AUTO_INCREMENT,
    clinic_id int unsigned NOT NULL,
    paciente_id int unsigned NOT NULL,
    profesional_id int unsigned NOT NULL,
    consulta_id int unsigned NULL,
    evaluado_at datetime(6) NOT NULL,
    estado varchar(12) NOT NULL,
    observaciones text NULL,
    version int unsigned NOT NULL DEFAULT 1,
    finalizado_at datetime(6) NULL,
    finalizado_by int unsigned NULL,
    anulado_at datetime(6) NULL,
    anulado_by int unsigned NULL,
    motivo_anulacion varchar(300) NULL,
    created_by int unsigned NOT NULL,
    updated_by int unsigned NULL,
    created_at datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_periodontogramas_clinic_id_id (clinic_id, id),
    KEY idx_periodontogramas_paciente_fecha (clinic_id, paciente_id, evaluado_at),
    CONSTRAINT fk_periodontogramas_clinic FOREIGN KEY (clinic_id) REFERENCES clinics (id) ${RESTRICT},
    CONSTRAINT fk_periodontogramas_paciente FOREIGN KEY (clinic_id, paciente_id) REFERENCES pacientes (clinic_id, id) ${RESTRICT},
    CONSTRAINT fk_periodontogramas_profesional FOREIGN KEY (clinic_id, profesional_id) REFERENCES profesionales (clinic_id, id) ${RESTRICT},
    CONSTRAINT fk_periodontogramas_consulta FOREIGN KEY (clinic_id, consulta_id) REFERENCES consultas (clinic_id, id) ${RESTRICT},
    CONSTRAINT fk_periodontogramas_created_by FOREIGN KEY (created_by) REFERENCES usuarios (id) ${RESTRICT},
    CONSTRAINT fk_periodontogramas_updated_by FOREIGN KEY (updated_by) REFERENCES usuarios (id) ${RESTRICT},
    CONSTRAINT fk_periodontogramas_finalizado_by FOREIGN KEY (finalizado_by) REFERENCES usuarios (id) ${RESTRICT},
    CONSTRAINT fk_periodontogramas_anulado_by FOREIGN KEY (anulado_by) REFERENCES usuarios (id) ${RESTRICT},
    CONSTRAINT chk_periodontogramas_estado CHECK (
      (estado = 'draft' AND finalizado_at IS NULL AND anulado_at IS NULL)
      OR (estado = 'final' AND finalizado_at IS NOT NULL AND anulado_at IS NULL)
      OR (estado = 'voided' AND anulado_at IS NOT NULL AND motivo_anulacion IS NOT NULL))
  ) ${TABLE_OPTIONS}`,
  `CREATE TABLE IF NOT EXISTS periodontograma_piezas (
    id int unsigned NOT NULL AUTO_INCREMENT,
    clinic_id int unsigned NOT NULL,
    periodontograma_id int unsigned NOT NULL,
    pieza tinyint unsigned NOT NULL,
    estado varchar(10) NOT NULL,
    movilidad tinyint unsigned NULL,
    furca_v tinyint unsigned NULL,
    furca_l tinyint unsigned NULL,
    furca_m tinyint unsigned NULL,
    furca_d tinyint unsigned NULL,
    nota varchar(300) NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_periodontograma_piezas (clinic_id, periodontograma_id, pieza),
    CONSTRAINT fk_periodontograma_piezas_evaluacion FOREIGN KEY (clinic_id, periodontograma_id) REFERENCES periodontogramas (clinic_id, id) ${RESTRICT},
    CONSTRAINT chk_periodontograma_piezas_fdi CHECK (pieza DIV 10 BETWEEN 1 AND 4 AND pieza MOD 10 BETWEEN 1 AND 8),
    CONSTRAINT chk_periodontograma_piezas_estado CHECK (estado IN ('presente', 'ausente', 'implante')),
    CONSTRAINT chk_periodontograma_piezas_movilidad CHECK (movilidad IS NULL OR movilidad <= 3),
    CONSTRAINT chk_periodontograma_piezas_furca CHECK (COALESCE(furca_v, 0) <= 3 AND COALESCE(furca_l, 0) <= 3 AND COALESCE(furca_m, 0) <= 3 AND COALESCE(furca_d, 0) <= 3),
    CONSTRAINT chk_periodontograma_piezas_solo_dientes CHECK (estado = 'presente' OR (movilidad IS NULL AND furca_v IS NULL AND furca_l IS NULL AND furca_m IS NULL AND furca_d IS NULL))
  ) ${TABLE_OPTIONS}`,
  `CREATE TABLE IF NOT EXISTS periodontograma_sitios (
    id int unsigned NOT NULL AUTO_INCREMENT,
    clinic_id int unsigned NOT NULL,
    periodontograma_id int unsigned NOT NULL,
    pieza tinyint unsigned NOT NULL,
    sitio char(2) NOT NULL,
    sondaje tinyint unsigned NULL,
    recesion tinyint NULL,
    sangrado tinyint(1) NULL,
    placa tinyint(1) NULL,
    supuracion tinyint(1) NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_periodontograma_sitios (clinic_id, periodontograma_id, pieza, sitio),
    CONSTRAINT fk_periodontograma_sitios_pieza FOREIGN KEY (clinic_id, periodontograma_id, pieza) REFERENCES periodontograma_piezas (clinic_id, periodontograma_id, pieza) ${RESTRICT},
    CONSTRAINT chk_periodontograma_sitios_sitio CHECK (sitio IN ('MV', 'V', 'DV', 'ML', 'L', 'DL')),
    CONSTRAINT chk_periodontograma_sitios_sondaje CHECK (sondaje IS NULL OR sondaje <= 20),
    CONSTRAINT chk_periodontograma_sitios_recesion CHECK (recesion IS NULL OR recesion BETWEEN -10 AND 20),
    CONSTRAINT chk_periodontograma_sitios_con_dato CHECK (sondaje IS NOT NULL OR recesion IS NOT NULL OR sangrado IS NOT NULL OR placa IS NOT NULL OR supuracion IS NOT NULL)
  ) ${TABLE_OPTIONS}`,
] as const;

/** Permiso nuevo, nombre, descripción y permiso de ficha que `dentist` debe conservar. */
export const PERIODONTOGRAM_PERMISSIONS = [
  [
    'clinic.periodontogram.read',
    'Ver periodontogramas',
    'Consultar, comparar e imprimir evaluaciones periodontales.',
    'clinic.records.read',
  ],
  [
    'clinic.periodontogram.write',
    'Registrar periodontogramas',
    'Crear, completar, finalizar y anular evaluaciones periodontales propias.',
    'clinic.records.write',
  ],
] as const;

export class Periodontogram1800000000022 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    for (const sql of PERIODONTOGRAM_CREATE_ORDER) await q.query(sql);

    for (const [
      code,
      name,
      description,
      equivalent,
    ] of PERIODONTOGRAM_PERMISSIONS) {
      await q.query(
        'INSERT INTO clinic_permissions (code, name, description) ' +
          'SELECT ?, ?, ? FROM DUAL WHERE NOT EXISTS ' +
          '(SELECT 1 FROM clinic_permissions WHERE code = ?)',
        [code, name, description, code],
      );
      await q.query(
        'INSERT INTO clinic_role_permissions (role_id, permission_id) ' +
          'SELECT r.id, p.id FROM clinic_roles r ' +
          'JOIN clinic_permissions p ON p.code = ? ' +
          'JOIN clinic_permissions e ON e.code = ? ' +
          'JOIN clinic_role_permissions x ON x.role_id = r.id AND x.permission_id = e.id ' +
          "WHERE r.code = 'dentist' AND NOT EXISTS (SELECT 1 FROM clinic_role_permissions y " +
          'WHERE y.role_id = r.id AND y.permission_id = p.id)',
        [code, equivalent],
      );
    }

    await q.query(`INSERT INTO clinic_navigation (id,nombre,detalle,icono,orden,grupo,permiso,area_code) VALUES
      ('clinica-odontograma','Odontograma','Estado y hallazgos de cada pieza dental','pi pi-th-large',10,'Odontología','clinic.records.read','dentistry'),
      ('clinica-periodontograma','Periodontograma','Sondaje, sangrado y evolución periodontal','pi pi-chart-bar',11,'Odontología','clinic.periodontogram.read','dentistry')
      ON DUPLICATE KEY UPDATE id=clinic_navigation.id`);
  }

  down(): Promise<void> {
    throw new Error(
      'Reversión bloqueada para preservar las evaluaciones periodontales. Una versión anterior de la aplicación puede funcionar con estas tablas presentes.',
    );
  }
}
