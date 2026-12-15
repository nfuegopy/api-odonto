import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { MenuRolGuard } from '../../common/guards/menu-rol.guard';
import { PlatformAdminGuard } from '../../identidad/guards/platform-admin.guard';

export const PERSONAS_FORBIDDEN_MESSAGE =
  'No tenés permiso para gestionar personas.';

/**
 * Acceso a Persona general. Va DESPUÉS de JwtAuthGuard.
 *
 * 1. `platform_admin` activo: sistema vigente, disponible en toda instalación migrada.
 * 2. Si no, el permiso heredado `menu_rol`, solo donde esas tablas ya existan. Las
 *    instalaciones nuevas no las tienen y no las necesitan: su ausencia deniega.
 *
 * No concede roles ni permisos clínicos: `personas` no son los pacientes de una clínica.
 */
@Injectable()
export class PersonasAccessGuard implements CanActivate {
  constructor(
    private readonly platform: PlatformAdminGuard,
    private readonly legacy: MenuRolGuard,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    try {
      return await this.platform.canActivate(context);
    } catch (error) {
      // 503: base sin esquema de plataforma; ahí solo puede decidir el permiso heredado.
      if (
        !(error instanceof ForbiddenException) &&
        !(error instanceof ServiceUnavailableException)
      )
        throw error;
    }
    try {
      return await this.legacy.canActivate(context);
    } catch (error) {
      const e = error as { code?: string; driverError?: { code?: string } };
      if (
        error instanceof ForbiddenException ||
        (e?.driverError?.code ?? e?.code) === 'ER_NO_SUCH_TABLE'
      )
        throw new ForbiddenException(PERSONAS_FORBIDDEN_MESSAGE);
      throw error;
    }
  }
}
