import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  ClinicAccessService,
  ClinicSchemaMissingError,
  type ClinicContext,
} from '../clinic-access.service';
import { REQUIRED_CLINIC_PERMISSIONS } from '../decorators/require-clinic-permission.decorator';

export const CLINIC_HEADER = 'x-clinic-id';

/** Códigos estables para que el cliente distinga el motivo (sin filtrar datos). */
export const CLINIC_CONTEXT_ERRORS = {
  required: {
    code: 'CLINIC_CONTEXT_REQUIRED',
    message: 'Seleccioná una clínica para continuar.',
  },
  invalid: {
    code: 'CLINIC_CONTEXT_INVALID',
    message: 'Identificador de clínica inválido.',
  },
  denied: {
    code: 'CLINIC_ACCESS_DENIED',
    message: 'No tenés acceso activo a esta clínica.',
  },
  permission: {
    code: 'CLINIC_PERMISSION_DENIED',
    message: 'No tenés permiso para esta acción en la clínica.',
  },
} as const;

type ClinicRequest = {
  user?: { id?: unknown };
  headers: Record<string, string | string[] | undefined>;
  clinicContext?: ClinicContext;
};

/**
 * OD-006 V1-6 (B3) — Contexto de clínica por petición.
 *
 * - Va DESPUÉS de JwtAuthGuard (cuenta activa, verificada y authz_version vigente).
 * - `X-Clinic-Id` es una SELECCIÓN del cliente, nunca una fuente de confianza: la
 *   autoridad sale de la membresía, revalidada en la base en CADA petición.
 * - Sin encabezado → 403 CLINIC_CONTEXT_REQUIRED; mal formado → 400; sin membresía
 *   activa en clínica activa con algún rol activo → 403 (también para
 *   platform_admin: no hay acceso clínico implícito); falta un permiso exigido por
 *   @RequireClinicPermission → 403. Esquema ausente → 503 (fail-closed).
 * - Deja el contexto en `request.clinicContext` (usar @CurrentClinic()). Los
 *   servicios deben filtrar SIEMPRE por ese clinic_id, nunca por body/query.
 */
@Injectable()
export class ClinicContextGuard implements CanActivate {
  constructor(
    private readonly access: ClinicAccessService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<ClinicRequest>();
    const user = req.user;
    if (!user || !Number.isInteger(user.id)) throw new UnauthorizedException();

    const raw = req.headers[CLINIC_HEADER];
    if (raw === undefined || raw === '')
      throw new ForbiddenException(CLINIC_CONTEXT_ERRORS.required);
    if (typeof raw !== 'string' || !/^[1-9][0-9]{0,9}$/.test(raw.trim()))
      throw new BadRequestException(CLINIC_CONTEXT_ERRORS.invalid);
    const clinicId = Number(raw.trim());
    if (clinicId > 4294967295)
      throw new BadRequestException(CLINIC_CONTEXT_ERRORS.invalid);

    let ctx: ClinicContext | null;
    try {
      ctx = await this.access.resolve(user.id as number, clinicId);
    } catch (error) {
      if (error instanceof ClinicSchemaMissingError)
        throw new ServiceUnavailableException();
      throw error;
    }
    if (!ctx) throw new ForbiddenException(CLINIC_CONTEXT_ERRORS.denied);

    const required =
      this.reflector.getAllAndOverride<string[] | undefined>(
        REQUIRED_CLINIC_PERMISSIONS,
        [context.getHandler(), context.getClass()],
      ) ?? [];
    if (!required.every((p) => ctx.permissions.includes(p)))
      throw new ForbiddenException(CLINIC_CONTEXT_ERRORS.permission);

    req.clinicContext = ctx;
    return true;
  }
}

/** Contexto validado por ClinicContextGuard. */
export const CurrentClinic = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): ClinicContext => {
    const c = ctx.switchToHttp().getRequest<ClinicRequest>().clinicContext;
    // Sin guard previo no hay contexto: nunca devolver algo vacío que parezca válido.
    if (!c) throw new ForbiddenException(CLINIC_CONTEXT_ERRORS.required);
    return c;
  },
);
