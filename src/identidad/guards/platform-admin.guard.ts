import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UserPlatformRole } from '../entities/user-platform-role.entity';

export const PLATFORM_ADMIN_ROLE_CODE = 'platform_admin' as const;
export const PLATFORM_ADMIN_FORBIDDEN_MESSAGE =
  'Se requiere el rol de administrador de plataforma.';

/**
 * OD-006 V1-3 — Exige una asignación `platform_admin` ACTIVA, revalidada en la base
 * en cada petición (una revocación corta el acceso en la petición siguiente, con
 * el mismo JWT). Debe ir DESPUÉS de JwtAuthGuard, que ya exige cuenta activa,
 * correo verificado y authz_version vigente.
 *
 * - No concede nada clínico: solo protege rutas /platform/*.
 * - Ignora X-Clinic-Id, el rol global heredado y cualquier dato del cliente.
 */
@Injectable()
export class PlatformAdminGuard implements CanActivate {
  private readonly logger = new Logger(PlatformAdminGuard.name);

  constructor(
    @InjectRepository(UserPlatformRole)
    private readonly assignments: Repository<UserPlatformRole>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const user = context
      .switchToHttp()
      .getRequest<{ user?: { id?: unknown } }>().user;
    if (!user || !Number.isInteger(user.id)) {
      throw new UnauthorizedException();
    }
    let active: number;
    try {
      active = await this.assignments.count({
        where: {
          user_id: user.id as number,
          status: 'active',
          role: { code: PLATFORM_ADMIN_ROLE_CODE },
        },
        relations: { role: true },
      });
    } catch (error) {
      // Base sin el esquema de plataforma (p. ej. dev sin la migración 04): fail-closed.
      if (
        (error as { code?: string; driverError?: { code?: string } })?.code ===
          'ER_NO_SUCH_TABLE' ||
        (error as { driverError?: { code?: string } })?.driverError?.code ===
          'ER_NO_SUCH_TABLE'
      ) {
        this.logger.error('Esquema de plataforma ausente en la base.');
        throw new ServiceUnavailableException();
      }
      throw error;
    }
    if (active < 1) {
      throw new ForbiddenException(PLATFORM_ADMIN_FORBIDDEN_MESSAGE);
    }
    return true;
  }
}
