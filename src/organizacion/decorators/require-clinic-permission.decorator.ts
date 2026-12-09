import { SetMetadata } from '@nestjs/common';

export const REQUIRED_CLINIC_PERMISSIONS = 'od:required-clinic-permissions';

/**
 * OD-006 V1-6 — Permisos clínicos exigidos (TODOS) por ClinicContextGuard sobre el
 * contexto de la petición. Sin este decorador, el guard solo exige acceso activo
 * a la clínica. No tiene relación con @Permiso (menús heredados).
 */
export const RequireClinicPermission = (...permissions: string[]) =>
  SetMetadata(REQUIRED_CLINIC_PERMISSIONS, permissions);
