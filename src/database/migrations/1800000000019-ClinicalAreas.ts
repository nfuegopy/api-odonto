import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ClinicalAreas1800000000019 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE IF NOT EXISTS area_types (
      code VARCHAR(48) PRIMARY KEY, name VARCHAR(128) NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await q.query(`INSERT INTO area_types (code,name) VALUES
      ('dentistry','Odontolog?a'),('general_medicine','Medicina general'),
      ('cranial_assessment','Evaluaci?n craneal y plagiocefalia')
      ON DUPLICATE KEY UPDATE code=area_types.code`);
    await q.query(`CREATE TABLE IF NOT EXISTS clinic_area_types (
      clinic_id INT UNSIGNED NOT NULL, area_code VARCHAR(48) NOT NULL,
      PRIMARY KEY(clinic_id,area_code), FOREIGN KEY(clinic_id) REFERENCES clinics(id),
      FOREIGN KEY(area_code) REFERENCES area_types(code)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await q.query(`INSERT INTO clinic_area_types (clinic_id,area_code)
      SELECT c.id,'dentistry' FROM clinics c WHERE NOT EXISTS
      (SELECT 1 FROM clinic_area_types a WHERE a.clinic_id=c.id)`);
    await q.query(`CREATE TABLE IF NOT EXISTS clinic_navigation (
      id VARCHAR(64) PRIMARY KEY, nombre VARCHAR(100) NOT NULL, detalle VARCHAR(200) NOT NULL,
      icono VARCHAR(64) NOT NULL, orden INT NOT NULL, grupo VARCHAR(64) NOT NULL DEFAULT 'Cl?nica',
      permiso VARCHAR(100) NOT NULL, area_code VARCHAR(48) NULL, enabled BOOLEAN NOT NULL DEFAULT TRUE,
      FOREIGN KEY(area_code) REFERENCES area_types(code)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await q.query(`INSERT INTO clinic_navigation (id,nombre,detalle,icono,orden,permiso,area_code)
      VALUES ('clinica-agenda','Agenda','Turnos del día y de la semana','pi pi-calendar',0,'clinic.appointments.read',NULL),
('clinica-pacientes','Pacientes','Alta, búsqueda y datos de contacto','pi pi-user',1,'clinic.patients.read',NULL),
('clinica-profesionales','Profesionales','Odontólogos, matrícula y especialidad','pi pi-id-card',2,'clinic.professionals.read',NULL),
('clinica-empleados','Empleados','Personal administrativo y asistencial','pi pi-briefcase',3,'clinic.members.read',NULL),
('clinica-procedimientos','Procedimientos','Catálogo y precios propios de esta clínica','pi pi-list-check',4,'clinic.catalog.read','dentistry'),
('clinica-miembros','Equipo de la clínica','Miembros y roles de esta clínica','pi pi-users',5,'clinic.members.read',NULL) ON DUPLICATE KEY UPDATE id=clinic_navigation.id`);
  }

  down(): Promise<void> {
    throw new Error(
      'Conservar las ?reas y la navegaci?n al revertir la aplicaci?n.',
    );
  }
}
