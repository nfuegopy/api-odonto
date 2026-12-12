/**
 * Política centralizada de autorización para revocar una membresía de clínica
 * desde el módulo operativo de Empleados (N-01).
 *
 * - La revocación general de miembros (odontólogos, administradores de clínica,
 *   cuentas con rol de plataforma) pertenece exclusivamente a Plataforma
 *   (`ClinicMembersService.revoke`).
 * - Desde Empleados, un `clinic_admin` SOLO puede revocar membresías cuyo
 *   conjunto de roles activos en la clínica sea estrictamente administrativo
 *   (`receptionist`, `staff_future`), NUNCA su propia membresía y NUNCA una
 *   cuenta con roles de plataforma.
 * - Comportamiento fail-closed: si una membresía no tiene roles activos o
 *   contiene cualquier rol no permitido, se rechaza la revocación.
 */
export const EMPLOYEE_REVOCABLE_ROLE_CODES = [
  'receptionist',
  'staff_future',
] as const;

export type EmployeeRevocationDenyReason =
  | 'self'
  | 'platform_admin'
  | 'protected_role';

export type EmployeeRevocationDecision =
  | { allowed: true }
  | { allowed: false; reason: EmployeeRevocationDenyReason };

export interface EmployeeRevocationContext {
  actorUserId: number;
  targetUserId: number;
  hasPlatformRole: boolean;
  activeClinicRoleCodes: readonly string[];
}

export function evaluateEmployeeMembershipRevocation(
  ctx: EmployeeRevocationContext,
): EmployeeRevocationDecision {
  if (ctx.targetUserId === ctx.actorUserId) {
    return { allowed: false, reason: 'self' };
  }
  if (ctx.hasPlatformRole) {
    return { allowed: false, reason: 'platform_admin' };
  }
  if (ctx.activeClinicRoleCodes.length === 0) {
    return { allowed: false, reason: 'protected_role' };
  }
  const allowedSet = new Set<string>(EMPLOYEE_REVOCABLE_ROLE_CODES);
  const allAllowed = ctx.activeClinicRoleCodes.every((code) =>
    allowedSet.has(code),
  );
  if (!allAllowed) {
    return { allowed: false, reason: 'protected_role' };
  }
  return { allowed: true };
}
