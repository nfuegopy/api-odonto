import { Transform } from 'class-transformer';

/**
 * Códigos de rol de clínica. Los roles viven en `clinic_roles`: los de base salen del
 * seed y el administrador de plataforma puede crear otros (PlatformRolesService).
 * La lista de roles asignables es la del catálogo, menos los reservados.
 */

/** Rol de la matriz aprobada que nunca se asigna, edita ni recibe permisos. */
export const RESERVED_CLINIC_ROLE_CODES: readonly string[] = ['staff_future'];

/** Códigos del ámbito de plataforma: un rol de clínica nunca puede usarlos. */
export const PLATFORM_ROLE_CODES: readonly string[] = ['platform_admin'];

/** Roles de base del sistema (seed). */
export const BASE_CLINIC_ROLE_CODES: readonly string[] = [
  'clinic_admin',
  'dentist',
  'receptionist',
];

export const CLINIC_ROLE_CODE_PATTERN = /^[a-z][a-z0-9_]{0,63}$/;

/** Máximo de roles en una sola invitación. */
export const MAX_ROLES_PER_INVITATION = 10;

/**
 * Forma válida y no reservada. La existencia en el catálogo la verifica el servicio
 * dentro de su transacción.
 */
export function isAssignableClinicRoleCode(code: unknown): code is string {
  return (
    typeof code === 'string' &&
    CLINIC_ROLE_CODE_PATTERN.test(code) &&
    !RESERVED_CLINIC_ROLE_CODES.includes(code) &&
    !PLATFORM_ROLE_CODES.includes(code)
  );
}

/** Código estable a partir del nombre visible ("Médico clínico" → "medico_clinico"). */
export function clinicRoleCodeFromName(name: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^[^a-z]+|_+$/g, '')
    .slice(0, 56)
    .replace(/_+$/, '');
  return slug || 'rol';
}

/**
 * Permiso → permisos sin los que no sirve (los endpoints y pantallas los exigen).
 * Se validan al guardar un rol para no dejar roles que fallan al usarse.
 */
export const CLINIC_PERMISSION_REQUIRES: Readonly<
  Record<string, readonly string[]>
> = Object.freeze({
  'clinic.patients.create': ['clinic.patients.read'],
  'clinic.patients.update': ['clinic.patients.read'],
  'clinic.patients.manage': ['clinic.patients.read'],
  'clinic.professionals.write': ['clinic.professionals.read'],
  'clinic.appointments.read': ['clinic.professionals.read'],
  'clinic.appointments.write': [
    'clinic.appointments.read',
    'clinic.patients.read',
  ],
  'clinic.appointments.manage_all': ['clinic.appointments.read'],
  'clinic.appointments.override_schedule': ['clinic.appointments.write'],
  'clinic.settings.write': ['clinic.appointments.read'],
  'clinic.records.read': ['clinic.patients.read'],
  'clinic.records.write': ['clinic.records.read'],
  'clinic.catalog.write': ['clinic.catalog.read'],
  'clinic.periodontogram.read': ['clinic.patients.read'],
  'clinic.periodontogram.write': ['clinic.periodontogram.read'],
});

/** Permisos requeridos que faltan en la selección. */
export function missingRequiredPermissions(
  codes: readonly string[],
): Array<{ permission: string; requires: string }> {
  const chosen = new Set(codes);
  return codes.flatMap((permission) =>
    (CLINIC_PERMISSION_REQUIRES[permission] ?? [])
      .filter((requires) => !chosen.has(requires))
      .map((requires) => ({ permission, requires })),
  );
}

export const TrimText = () =>
  Transform(({ value }: { value: unknown }): unknown =>
    typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value,
  );
