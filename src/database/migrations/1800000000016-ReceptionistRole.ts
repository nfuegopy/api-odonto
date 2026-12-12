import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * H-07 / D-01 / R-01 — Migración 16: catálogo CONGELADO de roles/permisos
 * clínicos y rol operativo de recepción (`receptionist`).
 *
 * - Inmutable y autocontenida (R-01): NO importa `seeds/roles.seed.ts` ni ningún
 *   otro módulo mutable. Cualquier cambio futuro de catálogos deberá ir en una
 *   nueva migración versionada.
 * - Idempotente: inserta únicamente filas ausentes mediante
 *   `INSERT ... SELECT ... WHERE NOT EXISTS`. Nunca ejecuta UPDATE, DELETE,
 *   REPLACE ni INSERT IGNORE: no sobrescribe ni elimina roles personalizados.
 * - Resultado exacto preservado:
 *   - 1 rol de plataforma (`platform_admin`).
 *   - 4 roles de clínica (`clinic_admin`, `dentist`, `receptionist`, `staff_future`).
 *   - 14 permisos en `clinic_permissions`.
 *   - 26 asignaciones en `clinic_role_permissions`:
 *     - `clinic_admin`: 12
 *     - `dentist`: 7
 *     - `receptionist`: 7
 *     - `staff_future`: 0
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

type FrozenEntry = readonly [code: string, name: string, description: string | null];
type FrozenMapping = readonly [role: string, permission: string];

export const FROZEN_MIGRATION_16_CATALOG = Object.freeze({
  platformRoles: Object.freeze<readonly FrozenEntry[]>([
    [
      'platform_admin',
      'Administrador de plataforma',
      'Administra clínicas y sus administradores. No concede acceso clínico sin membresía.',
    ],
  ]),
  clinicRoles: Object.freeze<readonly FrozenEntry[]>([
    [
      'clinic_admin',
      'Administrador de clínica',
      'Gestiona la clínica según los permisos asignados.',
    ],
    [
      'dentist',
      'Odontólogo',
      'Profesional odontólogo de la clínica.',
    ],
    [
      'receptionist',
      'Recepción',
      'Gestión administrativa de pacientes, agenda y consulta de profesionales. Sin acceso a historia clínica ni administración de roles.',
    ],
    [
      'staff_future',
      'Personal (reservado)',
      'Rol reservado sin permisos predeterminados (R-L3-09).',
    ],
  ]),
  clinicPermissions: Object.freeze<readonly FrozenEntry[]>([
    [
      'clinic.members.read',
      'Ver miembros de la clínica',
      'Consultar los usuarios con membresía en la clínica activa.',
    ],
    ['clinic.patients.read', 'Ver pacientes', null],
    ['clinic.patients.create', 'Registrar pacientes', null],
    ['clinic.patients.update', 'Editar datos de pacientes', null],
    ['clinic.patients.manage', 'Activar y desactivar pacientes', null],
    ['clinic.professionals.read', 'Ver profesionales', null],
    [
      'clinic.professionals.write',
      'Registrar, editar y activar profesionales',
      null,
    ],
    ['clinic.appointments.read', 'Ver la agenda', null],
    [
      'clinic.appointments.write',
      'Agendar, confirmar, reprogramar y cancelar turnos',
      null,
    ],
    [
      'clinic.appointments.manage_all',
      'Gestionar toda la agenda de la clínica',
      null,
    ],
    [
      'clinic.appointments.override_schedule',
      'Agendar fuera del horario de atención',
      null,
    ],
    [
      'clinic.settings.write',
      'Configurar la agenda de la clínica',
      null,
    ],
    ['clinic.records.read', 'Ver la ficha clínica', null],
    [
      'clinic.records.write',
      'Registrar antecedentes y consultas',
      null,
    ],
  ]),
  clinicRolePermissions: Object.freeze<readonly FrozenMapping[]>([
    // clinic_admin (12)
    ['clinic_admin', 'clinic.members.read'],
    ['clinic_admin', 'clinic.patients.read'],
    ['clinic_admin', 'clinic.patients.create'],
    ['clinic_admin', 'clinic.patients.update'],
    ['clinic_admin', 'clinic.patients.manage'],
    ['clinic_admin', 'clinic.professionals.read'],
    ['clinic_admin', 'clinic.professionals.write'],
    ['clinic_admin', 'clinic.appointments.read'],
    ['clinic_admin', 'clinic.appointments.write'],
    ['clinic_admin', 'clinic.appointments.manage_all'],
    ['clinic_admin', 'clinic.appointments.override_schedule'],
    ['clinic_admin', 'clinic.settings.write'],
    // dentist (7)
    ['dentist', 'clinic.patients.read'],
    ['dentist', 'clinic.patients.update'],
    ['dentist', 'clinic.professionals.read'],
    ['dentist', 'clinic.appointments.read'],
    ['dentist', 'clinic.appointments.write'],
    ['dentist', 'clinic.records.read'],
    ['dentist', 'clinic.records.write'],
    // receptionist (7)
    ['receptionist', 'clinic.patients.read'],
    ['receptionist', 'clinic.patients.create'],
    ['receptionist', 'clinic.patients.update'],
    ['receptionist', 'clinic.professionals.read'],
    ['receptionist', 'clinic.appointments.read'],
    ['receptionist', 'clinic.appointments.write'],
    ['receptionist', 'clinic.appointments.manage_all'],
  ]),
});

const insertCatalogSql = (table: string) =>
  `INSERT INTO \`${table}\` (\`code\`, \`name\`, \`description\`) ` +
  `SELECT ?, ?, ? FROM DUAL WHERE NOT EXISTS ` +
  `(SELECT 1 FROM \`${table}\` WHERE \`code\` = ?)`;

const INSERT_ROLE_PERMISSION_SQL =
  'INSERT INTO `clinic_role_permissions` (`role_id`, `permission_id`) ' +
  'SELECT r.`id`, p.`id` FROM `clinic_roles` r JOIN `clinic_permissions` p ' +
  'ON r.`code` = ? AND p.`code` = ? ' +
  'WHERE NOT EXISTS (SELECT 1 FROM `clinic_role_permissions` x ' +
  'WHERE x.`role_id` = r.`id` AND x.`permission_id` = p.`id`)';

export class ReceptionistRole1800000000016 implements MigrationInterface {
  name = 'ReceptionistRole1800000000016';

  async up(queryRunner: QueryRunner): Promise<void> {
    for (const [code, name, description] of FROZEN_MIGRATION_16_CATALOG.platformRoles) {
      await queryRunner.query(insertCatalogSql('platform_roles'), [
        code,
        name,
        description,
        code,
      ]);
    }
    for (const [code, name, description] of FROZEN_MIGRATION_16_CATALOG.clinicRoles) {
      await queryRunner.query(insertCatalogSql('clinic_roles'), [
        code,
        name,
        description,
        code,
      ]);
    }
    for (const [code, name, description] of FROZEN_MIGRATION_16_CATALOG.clinicPermissions) {
      await queryRunner.query(insertCatalogSql('clinic_permissions'), [
        code,
        name,
        description,
        code,
      ]);
    }
    for (const [role, permission] of FROZEN_MIGRATION_16_CATALOG.clinicRolePermissions) {
      await queryRunner.query(INSERT_ROLE_PERMISSION_SQL, [role, permission]);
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
