import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';

/**
 * OD-006-B (V1-5): el registro público no acepta campos de privilegio ni de
 * estado. Responde 422 antes del ValidationPipe (que daría 400 por campo no
 * declarado), para distinguir un intento de escalada de un error de formato.
 */
export const PRIVILEGE_FIELDS = Object.freeze([
  'rol',
  'rol_id',
  'role',
  'roles',
  'role_id',
  'role_code',
  'platform_role',
  'platform_roles',
  'clinic_id',
  'clinic',
  'tenant_id',
  'membership',
  'memberships',
  'persona_id',
  'account_status',
  'activo',
  'active',
  'verified',
  'email_verified',
  'email_verified_at',
  'authz_version',
  'email_version',
  'es_temporal',
]);

@Injectable()
export class RejectPrivilegeFieldsGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const body: unknown = context
      .switchToHttp()
      .getRequest<{ body?: unknown }>().body;
    if (body && typeof body === 'object' && !Array.isArray(body)) {
      const keys = Object.keys(body).map((k) => k.toLowerCase());
      if (keys.some((k) => PRIVILEGE_FIELDS.includes(k))) {
        throw new UnprocessableEntityException({
          code: 'PRIVILEGE_FIELDS_NOT_ALLOWED',
          message: 'La solicitud contiene campos no permitidos.',
        });
      }
    }
    return true;
  }
}
