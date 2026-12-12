import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * H-07 — Migración 16: rol operativo de recepción (`receptionist`).
 *
 * - No modifica ni amplía `staff_future` ("Personal administrativo (futuro)") ni
 *   `clinic_admin`.
 * - Otorga únicamente permisos administrativos mínimos para tareas de recepción:
 *   pacientes (lectura, alta, edición), profesionales (lectura), agenda y
 *   disponibilidad de toda la clínica.
 * - NO otorga permisos clínicos (`clinic.records.*`), ni baja de pacientes
 *   (`clinic.patients.manage`), ni administración de roles/miembros/empleados
 *   (`clinic.members.read`, `clinic.professionals.write`), ni configuración de agenda
 *   (`clinic.settings.write`, `clinic.appointments.override_schedule`).
 * - Idempotente en `up()`; `down()` aborta si existen membresías o invitaciones
 *   que referencian el rol `receptionist`.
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
    await queryRunner.query(
      'INSERT INTO `clinic_roles` (`code`, `name`, `description`) ' +
        'VALUES (?, ?, ?) ' +
        'ON DUPLICATE KEY UPDATE `name` = VALUES(`name`), `description` = VALUES(`description`)',
      [
        RECEPTIONIST_ROLE_CODE,
        'Recepción',
        'Gestión administrativa de pacientes, agenda y consulta de profesionales. Sin acceso a historia clínica ni administración de roles.',
      ],
    );

    const roleRows = (await queryRunner.query(
      'SELECT `id` FROM `clinic_roles` WHERE `code` = ? LIMIT 1',
      [RECEPTIONIST_ROLE_CODE],
    )) as Array<{ id: number }>;
    const roleId = roleRows[0]?.id;
    if (!roleId) {
      throw new Error('No se pudo obtener el id del rol receptionist.');
    }

    for (const permCode of RECEPTIONIST_PERMISSION_CODES) {
      const permRows = (await queryRunner.query(
        'SELECT `id` FROM `clinic_permissions` WHERE `code` = ? LIMIT 1',
        [permCode],
      )) as Array<{ id: number }>;
      const permId = permRows[0]?.id;
      if (!permId) {
        throw new Error(
          `Precondición incumplida: falta el permiso ${permCode} en clinic_permissions.`,
        );
      }
      await queryRunner.query(
        'INSERT IGNORE INTO `clinic_role_permissions` (`role_id`, `permission_id`) VALUES (?, ?)',
        [roleId, permId],
      );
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
