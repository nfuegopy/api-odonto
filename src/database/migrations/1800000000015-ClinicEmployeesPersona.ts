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
    await queryRunner.query(
      'ALTER TABLE `clinic_employees` ' +
        'ADD COLUMN `persona_id` int unsigned NULL AFTER `clinic_id`, ' +
        'ADD UNIQUE KEY `uq_clinic_employees_clinic_persona` (`clinic_id`, `persona_id`), ' +
        'ADD CONSTRAINT `fk_clinic_employees_persona` FOREIGN KEY (`clinic_id`, `persona_id`) ' +
        'REFERENCES `clinic_personas` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE `clinic_employees` ' +
        'DROP FOREIGN KEY `fk_clinic_employees_persona`, ' +
        'DROP INDEX `uq_clinic_employees_clinic_persona`, ' +
        'DROP COLUMN `persona_id`',
    );
  }
}
