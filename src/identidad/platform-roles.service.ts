import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UserPlatformRole } from './entities/user-platform-role.entity';

/**
 * OD-006 V1-7a — Códigos de rol de plataforma ACTIVOS de un usuario, leídos de la
 * base (nunca del cliente ni del JWT). Solo informa a la interfaz: la autorización
 * real sigue en PlatformAdminGuard, que revalida en cada petición.
 *
 * Si la base no tiene el esquema de plataforma (p. ej. dev sin la migración 04),
 * devuelve [] (lado seguro: sin roles) para no romper /auth/me ni el login heredado.
 */
@Injectable()
export class PlatformRolesService {
  private readonly logger = new Logger(PlatformRolesService.name);

  constructor(
    @InjectRepository(UserPlatformRole)
    private readonly assignments: Repository<UserPlatformRole>,
  ) {}

  async activeCodes(userId: number): Promise<string[]> {
    try {
      const rows = await this.assignments.find({
        where: { user_id: userId, status: 'active' },
        relations: { role: true },
      });
      return [...new Set(rows.map((r) => r.role?.code).filter(Boolean))].sort();
    } catch (error) {
      const e = error as { code?: string; driverError?: { code?: string } };
      if (
        e?.code === 'ER_NO_SUCH_TABLE' ||
        e?.driverError?.code === 'ER_NO_SUCH_TABLE'
      ) {
        this.logger.warn(
          'Esquema de plataforma ausente: sin roles de plataforma.',
        );
        return [];
      }
      throw error;
    }
  }
}
