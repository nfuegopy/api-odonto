import type { MigrationInterface, QueryRunner } from 'typeorm';
import { buildSeedPlan } from '../seeds/roles.seed';

/**
 * H-07 / D-01 — Migración 16: catálogo completo de roles/permisos clínicos y rol
 * operativo de recepción (`receptionist`).
 *
 * - Autocontenida e idempotente: utiliza `buildSeedPlan()` con
 *   `INSERT ... SELECT ... WHERE NOT EXISTS`, por lo que una instalación nueva
 *   puede ejecutar las migraciones 01→16 en orden y quedar con todos los roles,
 *   los 14 permisos y las 26 asignaciones sin depender de scripts no versionados.
 * - Nunca usa UPDATE/DELETE/REPLACE/INSERT IGNORE: no sobrescribe ni elimina
 *   roles o nombres personalizados existentes.
 * - `staff_future` permanece con 0 permisos.
 * - `receptionist` recibe únicamente permisos administrativos mínimos (pacientes
 *   lectura/alta/edición, profesionales lectura, agenda y disponibilidad de toda
 *   la clínica); NO recibe historia clínica, odontograma, tratamientos, baja de
 *   pacientes ni administración de roles/empleados.
 * - `down()` aborta si existen membresías o invitaciones que referencian
 *   `receptionist`, y solo elimina ese rol y sus asignaciones.
 */
export const RECEPTIONIST_ROLE_CODE = 'receptionist' as const;
export const RECEPTIONIST_PERMISSION_CODES = [
  'clinic.patients.read',
  'clinic.patients.create',
  'clinic.patients.update',
  'clinic.professionals.read',
  'clinic.appointments.read',
  'clinic.appointments.write',
  'clinic.appointments.manage_all',
] as const;

export class ReceptionistRole1800000000016 implements MigrationInterface {
  name = 'ReceptionistRole1800000000016';

  async up(queryRunner: QueryRunner): Promise<void> {
    const plan = buildSeedPlan();
    for (const stmt of plan) {
      await queryRunner.query(stmt.sql, [...stmt.params]);
    }
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    const roleRows = (await queryRunner.query(
      'SELECT `id` FROM `clinic_roles` WHERE `code` = ? LIMIT 1',
      [RECEPTIONIST_ROLE_CODE],
    )) as Array<{ id: number }>;
    const roleId = roleRows[0]?.id;
    if (!roleId) {
      return;
    }

    const memCount = (await queryRunner.query(
      'SELECT COUNT(*) AS total FROM `clinic_membership_roles` WHERE `clinic_role_id` = ?',
      [roleId],
    )) as Array<{ total?: string | number }>;
    const invCount = (await queryRunner.query(
      'SELECT COUNT(*) AS total FROM `clinic_invitation_roles` WHERE `clinic_role_id` = ?',
      [roleId],
    )) as Array<{ total?: string | number }>;

    const totalMem = Number(memCount[0]?.total ?? 0);
    const totalInv = Number(invCount[0]?.total ?? 0);
    if (totalMem > 0 || totalInv > 0) {
      throw new Error(
        `No se puede revertir la migración 16: el rol receptionist está referenciado por ${totalMem} membresía(s) y ${totalInv} invitación(es).`,
      );
    }

    await queryRunner.query(
      'DELETE FROM `clinic_role_permissions` WHERE `role_id` = ?',
      [roleId],
    );
    await queryRunner.query('DELETE FROM `clinic_roles` WHERE `id` = ?', [
      roleId,
    ]);
  }
}
