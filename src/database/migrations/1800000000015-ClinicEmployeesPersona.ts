import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * OD-006 / Identidad unificada — Migración 15:
 * Vincula `clinic_employees` con `clinic_personas` de forma opcional (`persona_id NULL`).
 *
 * Cardinalidad y evolución de cargos:
 * - UNIQUE(clinic_id, persona_id): una persona civil tiene a lo sumo una ficha laboral
 *   en cada clínica (coherente con `pacientes` y `profesionales`). En MySQL múltiples
 *   valores NULL no colisionan, por lo que las filas previas sin `persona_id` siguen
 *   siendo válidas.
 * - Los cambios de cargo o función laboral se actualizan en la ficha existente (sin
 *   duplicar la identidad civil). Si en el futuro se requiere historial laboral
 *   multi-contrato, se agregará una tabla `clinic_employee_assignments` separada.
 * - FK compuesta (clinic_id, persona_id) -> clinic_personas(clinic_id, id) con RESTRICT.
 * - No se modifica `display_name`, `membership_id` ni ninguna migración anterior.
 */
export class ClinicEmployeesPersona1800000000015 implements MigrationInterface {
  name = 'ClinicEmployeesPersona1800000000015';

  async up(queryRunner: QueryRunner): Promise<void> {
    const hasTable = async (table: string): Promise<boolean> => {
      const rows = (await queryRunner.query(
        'SELECT 1 FROM information_schema.TABLES ' +
          'WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? LIMIT 1',
        [table],
      )) as unknown[];
      return rows.length > 0;
    };

    if (!(await hasTable('clinic_employees'))) {
      throw new Error(
        'Precondición incumplida: falta la tabla clinic_employees (migración 06).',
      );
    }
    if (!(await hasTable('clinic_personas'))) {
      throw new Error(
        'Precondición incumplida: falta la tabla clinic_personas (migración 09).',
      );
    }

    const colRows = (await queryRunner.query(
      'SELECT 1 FROM information_schema.COLUMNS ' +
        "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'clinic_employees' AND COLUMN_NAME = 'persona_id' LIMIT 1",
    )) as unknown[];
    const idxRows = (await queryRunner.query(
      'SELECT 1 FROM information_schema.STATISTICS ' +
        "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'clinic_employees' AND INDEX_NAME = 'uq_clinic_employees_clinic_persona' LIMIT 1",
    )) as unknown[];
    const fkRows = (await queryRunner.query(
      'SELECT 1 FROM information_schema.TABLE_CONSTRAINTS ' +
        "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'clinic_employees' " +
        "AND CONSTRAINT_NAME = 'fk_clinic_employees_persona' AND CONSTRAINT_TYPE = 'FOREIGN KEY' LIMIT 1",
    )) as unknown[];

    if (colRows.length === 0) {
      await queryRunner.query(
        'ALTER TABLE `clinic_employees` ' +
          'ADD COLUMN `persona_id` int unsigned NULL AFTER `clinic_id`',
      );
    }
    if (idxRows.length === 0) {
      await queryRunner.query(
        'ALTER TABLE `clinic_employees` ' +
          'ADD UNIQUE KEY `uq_clinic_employees_clinic_persona` (`clinic_id`, `persona_id`)',
      );
    }
    if (fkRows.length === 0) {
      await queryRunner.query(
        'ALTER TABLE `clinic_employees` ' +
          'ADD CONSTRAINT `fk_clinic_employees_persona` FOREIGN KEY (`clinic_id`, `persona_id`) ' +
          'REFERENCES `clinic_personas` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT',
      );
    }
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    const colRows = (await queryRunner.query(
      'SELECT 1 FROM information_schema.COLUMNS ' +
        "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'clinic_employees' AND COLUMN_NAME = 'persona_id' LIMIT 1",
    )) as unknown[];
    if (colRows.length === 0) {
      return;
    }

    const linked = (await queryRunner.query(
      'SELECT COUNT(*) AS total FROM `clinic_employees` WHERE `persona_id` IS NOT NULL',
    )) as Array<{ total?: string | number }>;
    const count = Number(linked[0]?.total ?? 0);
    if (count > 0) {
      throw new Error(
        `No se puede revertir la migración 15: existen ${count} empleado(s) con persona_id vinculado.`,
      );
    }

    const fkRows = (await queryRunner.query(
      'SELECT 1 FROM information_schema.TABLE_CONSTRAINTS ' +
        "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'clinic_employees' " +
        "AND CONSTRAINT_NAME = 'fk_clinic_employees_persona' AND CONSTRAINT_TYPE = 'FOREIGN KEY' LIMIT 1",
    )) as unknown[];
    if (fkRows.length > 0) {
      await queryRunner.query(
        'ALTER TABLE `clinic_employees` DROP FOREIGN KEY `fk_clinic_employees_persona`',
      );
    }

    const idxRows = (await queryRunner.query(
      'SELECT 1 FROM information_schema.STATISTICS ' +
        "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'clinic_employees' AND INDEX_NAME = 'uq_clinic_employees_clinic_persona' LIMIT 1",
    )) as unknown[];
    if (idxRows.length > 0) {
      await queryRunner.query(
        'ALTER TABLE `clinic_employees` DROP INDEX `uq_clinic_employees_clinic_persona`',
      );
    }

    await queryRunner.query(
      'ALTER TABLE `clinic_employees` DROP COLUMN `persona_id`',
    );
  }
}
