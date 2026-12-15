/**
 * OD-006-G11 (V1-1) — Catálogo mínimo de roles y permisos (solo catálogos).
 *
 * - Siembra ÚNICAMENTE catálogos: platform_roles, clinic_roles, clinic_permissions y la
 *   asignación rol↔permiso de clínica. Nunca usuarios, contraseñas, clínicas,
 *   membresías ni asignaciones de roles de plataforma a usuarios (R-L3-06).
 * - Códigos oficiales en minúsculas (R-L3-12). staff_future sin permisos (R-L3-09).
 * - La autoridad de plataforma es el rol `platform_admin`: no existe catálogo de
 *   permisos de plataforma (B6 corregido).
 * - Idempotente: cada sentencia inserta solo si el código no existe (INSERT ... SELECT
 *   ... WHERE NOT EXISTS). Nunca UPDATE, DELETE, REPLACE ni INSERT IGNORE: no pisa
 *   cambios manuales ni oculta errores de restricciones.
 * - Ampliable por verticales (pacientes, profesionales, agenda) agregando entradas;
 *   nunca renombrando ni borrando códigos existentes.
 */

export interface CatalogEntry {
  readonly code: string;
  readonly name: string;
  readonly description: string | null;
}

export interface RolePermissionEntry {
  readonly role: string;
  readonly permission: string;
}

export interface SeedCatalog {
  readonly platformRoles: readonly CatalogEntry[];
  readonly clinicRoles: readonly CatalogEntry[];
  readonly clinicPermissions: readonly CatalogEntry[];
  readonly clinicRolePermissions: readonly RolePermissionEntry[];
}

export interface SeedStatement {
  readonly table:
    | 'platform_roles'
    | 'clinic_roles'
    | 'clinic_permissions'
    | 'clinic_role_permissions';
  readonly key: string;
  readonly sql: string;
  readonly params: readonly string[];
}

export const SEED_CATALOG: SeedCatalog = Object.freeze({
  platformRoles: Object.freeze([
    Object.freeze({
      code: 'platform_admin',
      name: 'Administrador de plataforma',
      description:
        'Administra clínicas y sus administradores. No concede acceso clínico sin membresía.',
    }),
  ]),
  clinicRoles: Object.freeze([
    Object.freeze({
      code: 'clinic_admin',
      name: 'Administrador de clínica',
      description: 'Gestiona la clínica según los permisos asignados.',
    }),
    Object.freeze({
      code: 'dentist',
      name: 'Odontólogo',
      description: 'Profesional odontólogo de la clínica.',
    }),
    Object.freeze({
      code: 'receptionist',
      name: 'Recepción',
      description:
        'Gestión administrativa de pacientes, agenda y consulta de profesionales. Sin acceso a historia clínica ni administración de roles.',
    }),
    Object.freeze({
      code: 'staff_future',
      name: 'Personal (reservado)',
      description: 'Rol reservado sin permisos predeterminados (R-L3-09).',
    }),
  ]),
  clinicPermissions: Object.freeze([
    Object.freeze({
      code: 'clinic.members.read',
      name: 'Ver miembros de la clínica',
      description: 'Consultar los usuarios con membresía en la clínica activa.',
    }),
    Object.freeze({
      code: 'clinic.patients.read',
      name: 'Ver pacientes',
      description: null,
    }),
    Object.freeze({
      code: 'clinic.patients.create',
      name: 'Registrar pacientes',
      description: null,
    }),
    Object.freeze({
      code: 'clinic.patients.update',
      name: 'Editar datos de pacientes',
      description: null,
    }),
    Object.freeze({
      code: 'clinic.patients.manage',
      name: 'Activar y desactivar pacientes',
      description: null,
    }),
    Object.freeze({
      code: 'clinic.professionals.read',
      name: 'Ver profesionales',
      description: null,
    }),
    Object.freeze({
      code: 'clinic.professionals.write',
      name: 'Registrar, editar y activar profesionales',
      description: null,
    }),
    Object.freeze({
      code: 'clinic.appointments.read',
      name: 'Ver la agenda',
      description: null,
    }),
    Object.freeze({
      code: 'clinic.appointments.write',
      name: 'Agendar, confirmar, reprogramar y cancelar turnos',
      description: null,
    }),
    Object.freeze({
      code: 'clinic.appointments.manage_all',
      name: 'Gestionar toda la agenda de la clínica',
      description: null,
    }),
    Object.freeze({
      code: 'clinic.appointments.override_schedule',
      name: 'Agendar fuera del horario de atención',
      description: null,
    }),
    Object.freeze({
      code: 'clinic.settings.write',
      name: 'Configurar la agenda de la clínica',
      description: null,
    }),
    Object.freeze({
      code: 'clinic.records.read',
      name: 'Ver la ficha clínica',
      description: null,
    }),
    Object.freeze({
      code: 'clinic.records.write',
      name: 'Registrar antecedentes y consultas',
      description: null,
    }),
    Object.freeze({
      code: 'clinic.catalog.read',
      name: 'Consultar catálogo de procedimientos',
      description:
        'Ver los procedimientos globales efectivos y los propios de la clínica activa.',
    }),
    Object.freeze({
      code: 'clinic.catalog.write',
      name: 'Administrar procedimientos de la clínica',
      description:
        'Personalizar precios/estado de procedimientos globales y crear/editar procedimientos propios de la clínica activa.',
    }),
    Object.freeze({
      code: 'clinic.periodontogram.read',
      name: 'Ver periodontogramas',
      description: 'Consultar, comparar e imprimir evaluaciones periodontales.',
    }),
    Object.freeze({
      code: 'clinic.periodontogram.write',
      name: 'Registrar periodontogramas',
      description:
        'Crear, completar, finalizar y anular evaluaciones periodontales propias.',
    }),
  ]),
  clinicRolePermissions: Object.freeze([
    // clinic_admin (14 permisos; sin records clínico)
    Object.freeze({ role: 'clinic_admin', permission: 'clinic.members.read' }),
    Object.freeze({ role: 'clinic_admin', permission: 'clinic.patients.read' }),
    Object.freeze({ role: 'clinic_admin', permission: 'clinic.patients.create' }),
    Object.freeze({ role: 'clinic_admin', permission: 'clinic.patients.update' }),
    Object.freeze({ role: 'clinic_admin', permission: 'clinic.patients.manage' }),
    Object.freeze({ role: 'clinic_admin', permission: 'clinic.professionals.read' }),
    Object.freeze({ role: 'clinic_admin', permission: 'clinic.professionals.write' }),
    Object.freeze({ role: 'clinic_admin', permission: 'clinic.appointments.read' }),
    Object.freeze({ role: 'clinic_admin', permission: 'clinic.appointments.write' }),
    Object.freeze({ role: 'clinic_admin', permission: 'clinic.appointments.manage_all' }),
    Object.freeze({ role: 'clinic_admin', permission: 'clinic.appointments.override_schedule' }),
    Object.freeze({ role: 'clinic_admin', permission: 'clinic.settings.write' }),
    Object.freeze({ role: 'clinic_admin', permission: 'clinic.catalog.read' }),
    Object.freeze({ role: 'clinic_admin', permission: 'clinic.catalog.write' }),
    // dentist (10 permisos)
    Object.freeze({ role: 'dentist', permission: 'clinic.patients.read' }),
    Object.freeze({ role: 'dentist', permission: 'clinic.patients.update' }),
    Object.freeze({ role: 'dentist', permission: 'clinic.professionals.read' }),
    Object.freeze({ role: 'dentist', permission: 'clinic.appointments.read' }),
    Object.freeze({ role: 'dentist', permission: 'clinic.appointments.write' }),
    Object.freeze({ role: 'dentist', permission: 'clinic.records.read' }),
    Object.freeze({ role: 'dentist', permission: 'clinic.records.write' }),
    Object.freeze({ role: 'dentist', permission: 'clinic.catalog.read' }),
    Object.freeze({ role: 'dentist', permission: 'clinic.periodontogram.read' }),
    Object.freeze({ role: 'dentist', permission: 'clinic.periodontogram.write' }),
    // receptionist (7 permisos mínimos; sin records ni administración)
    Object.freeze({ role: 'receptionist', permission: 'clinic.patients.read' }),
    Object.freeze({ role: 'receptionist', permission: 'clinic.patients.create' }),
    Object.freeze({ role: 'receptionist', permission: 'clinic.patients.update' }),
    Object.freeze({ role: 'receptionist', permission: 'clinic.professionals.read' }),
    Object.freeze({ role: 'receptionist', permission: 'clinic.appointments.read' }),
    Object.freeze({ role: 'receptionist', permission: 'clinic.appointments.write' }),
    Object.freeze({ role: 'receptionist', permission: 'clinic.appointments.manage_all' }),
  ]),
});

/** Roles que nunca deben recibir permisos desde el seed. */
export const ROLES_WITHOUT_PERMISSIONS = Object.freeze(['staff_future']);

const CODE_PATTERN = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$/;

/** Devuelve la lista de problemas del catálogo (vacía si es válido). */
export function validateSeedCatalog(catalog: SeedCatalog): string[] {
  const problems: string[] = [];
  const groups: Array<[string, readonly CatalogEntry[]]> = [
    ['platformRoles', catalog.platformRoles],
    ['clinicRoles', catalog.clinicRoles],
    ['clinicPermissions', catalog.clinicPermissions],
  ];
  for (const [group, entries] of groups) {
    const seen = new Set<string>();
    for (const e of entries) {
      if (!CODE_PATTERN.test(e.code))
        problems.push(`${group}: código no permitido "${e.code}"`);
      if (seen.has(e.code.toLowerCase()))
        problems.push(`${group}: código duplicado "${e.code}"`);
      seen.add(e.code.toLowerCase());
      if (!e.name.trim())
        problems.push(`${group}: nombre vacío en "${e.code}"`);
    }
  }
  const roleCodes = new Set(catalog.clinicRoles.map((r) => r.code));
  const permCodes = new Set(catalog.clinicPermissions.map((p) => p.code));
  const pairs = new Set<string>();
  for (const a of catalog.clinicRolePermissions) {
    if (!roleCodes.has(a.role))
      problems.push(`asignación con rol desconocido "${a.role}"`);
    if (!permCodes.has(a.permission))
      problems.push(`asignación con permiso desconocido "${a.permission}"`);
    if (ROLES_WITHOUT_PERMISSIONS.includes(a.role))
      problems.push(`el rol reservado "${a.role}" no puede recibir permisos`);
    const pair = `${a.role}|${a.permission}`;
    if (pairs.has(pair)) problems.push(`asignación duplicada ${pair}`);
    pairs.add(pair);
  }
  return problems;
}

const insertCatalogSql = (table: string) =>
  `INSERT INTO \`${table}\` (\`code\`, \`name\`, \`description\`) ` +
  `SELECT ?, ?, ? FROM DUAL WHERE NOT EXISTS ` +
  `(SELECT 1 FROM \`${table}\` WHERE \`code\` = ?)`;

export const INSERT_ROLE_PERMISSION_SQL =
  'INSERT INTO `clinic_role_permissions` (`role_id`, `permission_id`) ' +
  'SELECT r.`id`, p.`id` FROM `clinic_roles` r JOIN `clinic_permissions` p ' +
  'ON r.`code` = ? AND p.`code` = ? ' +
  'WHERE NOT EXISTS (SELECT 1 FROM `clinic_role_permissions` x ' +
  'WHERE x.`role_id` = r.`id` AND x.`permission_id` = p.`id`)';

/** Sentencias parametrizadas, en orden de dependencias (catálogos antes de la asignación). */
export function buildSeedPlan(
  catalog: SeedCatalog = SEED_CATALOG,
): SeedStatement[] {
  const problems = validateSeedCatalog(catalog);
  if (problems.length) {
    throw new Error(`Catálogo de seeds inválido: ${problems.join('; ')}`);
  }
  const catalogStatements = (
    table: 'platform_roles' | 'clinic_roles' | 'clinic_permissions',
    entries: readonly CatalogEntry[],
  ): SeedStatement[] =>
    entries.map((e) => ({
      table,
      key: e.code,
      sql: insertCatalogSql(table),
      params: [e.code, e.name, e.description ?? null, e.code] as string[],
    }));
  return [
    ...catalogStatements('platform_roles', catalog.platformRoles),
    ...catalogStatements('clinic_roles', catalog.clinicRoles),
    ...catalogStatements('clinic_permissions', catalog.clinicPermissions),
    ...catalog.clinicRolePermissions.map((a) => ({
      table: 'clinic_role_permissions' as const,
      key: `${a.role}->${a.permission}`,
      sql: INSERT_ROLE_PERMISSION_SQL,
      params: [a.role, a.permission],
    })),
  ];
}
