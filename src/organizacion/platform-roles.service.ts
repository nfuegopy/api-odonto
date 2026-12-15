import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In, type EntityManager } from 'typeorm';
import { SecurityEventsService } from '../identidad/security-events.service';
import {
  BASE_CLINIC_ROLE_CODES,
  CLINIC_PERMISSION_REQUIRES,
  PLATFORM_ROLE_CODES,
  RESERVED_CLINIC_ROLE_CODES,
  clinicRoleCodeFromName,
  missingRequiredPermissions,
} from './clinic-role-codes';
import type { SaveClinicRoleDto } from './dto/platform-role.dto';
import { ClinicMembershipRole } from './entities/clinic-membership-role.entity';
import { ClinicPermission } from './entities/clinic-permission.entity';
import { ClinicRolePermission } from './entities/clinic-role-permission.entity';
import { ClinicRole } from './entities/clinic-role.entity';

export const PLATFORM_ROLE_ERRORS = {
  notFound: { code: 'CLINIC_ROLE_NOT_FOUND', message: 'El rol no existe.' },
  reserved: {
    code: 'CLINIC_ROLE_RESERVED',
    message: 'Este rol está reservado por el sistema y no se puede modificar.',
  },
  duplicated: {
    code: 'CLINIC_ROLE_DUPLICATED',
    message: 'Ya existe un rol con ese nombre.',
  },
  permission: {
    code: 'CLINIC_PERMISSION_UNKNOWN',
    message: 'Algún permiso elegido no existe.',
  },
} as const;

export interface ClinicRoleView {
  id: number;
  code: string;
  name: string;
  description: string | null;
  /** Rol de base del sistema (no creado desde la pantalla). */
  base: boolean;
  permissions: string[];
  /** Asignaciones activas en todas las clínicas. */
  members: number;
}

export interface ClinicRolesCatalog {
  roles: ClinicRoleView[];
  permissions: Array<{
    code: string;
    name: string;
    description: string | null;
    requires: string[];
  }>;
}

function isDuplicate(error: unknown): boolean {
  const e = error as { code?: string; driverError?: { code?: string } };
  return e?.code === 'ER_DUP_ENTRY' || e?.driverError?.code === 'ER_DUP_ENTRY';
}

/**
 * Roles de clínica administrados por el administrador de plataforma.
 *
 * - Catálogo global: un rol y sus permisos valen para todas las clínicas donde se asigne.
 * - Solo combina permisos de clínica existentes: no crea permisos ni toca
 *   `platform_roles`, así que ningún rol puede otorgar administración de plataforma.
 * - El código se genera al crear y no cambia nunca. Los roles reservados no se listan
 *   ni se editan. No hay borrado.
 * - ClinicContextGuard lee los permisos de la base en cada petición: un cambio rige
 *   desde la acción siguiente de cada persona con ese rol.
 * - Cada alta o cambio se audita en la misma transacción.
 */
@Injectable()
export class PlatformRolesService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly events: SecurityEventsService,
  ) {}

  async catalog(): Promise<ClinicRolesCatalog> {
    const m = this.ds.manager;
    const permissions = await m
      .getRepository(ClinicPermission)
      .find({ order: { id: 'ASC' } });
    return {
      roles: await this.views(m),
      permissions: permissions.map((p) => ({
        code: p.code,
        name: p.name,
        description: p.description,
        requires: [...(CLINIC_PERMISSION_REQUIRES[p.code] ?? [])],
      })),
    };
  }

  async create(dto: SaveClinicRoleDto, actorUserId: number) {
    try {
      return await this.ds.transaction(async (m) => {
        await this.assertNameFree(m, dto.name);
        const permissions = await this.resolvePermissions(
          m,
          dto.permission_codes,
        );
        const code = await this.freeCode(m, dto.name);
        const inserted = await m.getRepository(ClinicRole).insert({
          code,
          name: dto.name,
          description: dto.description || null,
        });
        const id = Number(inserted.identifiers[0].id);
        await m
          .getRepository(ClinicRolePermission)
          .insert(
            permissions.map((p) => ({ role_id: id, permission_id: p.id })),
          );
        await this.events.record(m, {
          event_type: 'role.created',
          result: 'success',
          actor_user_id: actorUserId,
          details: { role: code, added: permissions.map((p) => p.code) },
        });
        return this.view(m, id);
      });
    } catch (error) {
      if (isDuplicate(error))
        throw new ConflictException(PLATFORM_ROLE_ERRORS.duplicated);
      throw error;
    }
  }

  async update(id: number, dto: SaveClinicRoleDto, actorUserId: number) {
    return this.ds.transaction(async (m) => {
      const role = await m.getRepository(ClinicRole).findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!role) throw new NotFoundException(PLATFORM_ROLE_ERRORS.notFound);
      if (RESERVED_CLINIC_ROLE_CODES.includes(role.code))
        throw new ConflictException(PLATFORM_ROLE_ERRORS.reserved);
      await this.assertNameFree(m, dto.name, id);
      const wanted = await this.resolvePermissions(m, dto.permission_codes);

      const links = m.getRepository(ClinicRolePermission);
      const current = await links.find({ where: { role_id: id } });
      const wantedIds = new Set(wanted.map((p) => p.id));
      const currentIds = new Set(current.map((c) => c.permission_id));
      const added = wanted.filter((p) => !currentIds.has(p.id));
      const removedIds = [...currentIds].filter((x) => !wantedIds.has(x));
      const removed = removedIds.length
        ? await m
            .getRepository(ClinicPermission)
            .find({ where: { id: In(removedIds) } })
        : [];

      await m
        .getRepository(ClinicRole)
        .update(
          { id },
          { name: dto.name, description: dto.description || null },
        );
      if (removedIds.length)
        await links.delete({ role_id: id, permission_id: In(removedIds) });
      if (added.length)
        await links.insert(
          added.map((p) => ({ role_id: id, permission_id: p.id })),
        );
      await this.events.record(m, {
        event_type: 'role.updated',
        result: 'success',
        actor_user_id: actorUserId,
        details: {
          role: role.code,
          renamed: role.name !== dto.name,
          added: added.map((p) => p.code),
          removed: removed.map((p) => p.code),
        },
      });
      return this.view(m, id);
    });
  }

  private async assertNameFree(m: EntityManager, name: string, ownId?: number) {
    // La intercalación de la columna ignora mayúsculas y acentos.
    const same = await m.getRepository(ClinicRole).find({ where: { name } });
    if (same.some((r) => r.id !== ownId))
      throw new ConflictException(PLATFORM_ROLE_ERRORS.duplicated);
  }

  private async resolvePermissions(m: EntityManager, codes: string[]) {
    const found = await m
      .getRepository(ClinicPermission)
      .find({ where: { code: In(codes) } });
    if (found.length !== codes.length)
      throw new BadRequestException(PLATFORM_ROLE_ERRORS.permission);
    const [gap] = missingRequiredPermissions(codes);
    if (gap) {
      const required = await m
        .getRepository(ClinicPermission)
        .findOne({ where: { code: gap.requires } });
      const chosen = found.find((p) => p.code === gap.permission);
      throw new BadRequestException({
        code: 'CLINIC_PERMISSION_DEPENDENCY',
        message: `"${chosen?.name ?? gap.permission}" necesita también "${required?.name ?? gap.requires}".`,
      });
    }
    return found;
  }

  private async freeCode(m: EntityManager, name: string): Promise<string> {
    const base = clinicRoleCodeFromName(name);
    const roles = await m.getRepository(ClinicRole).find();
    const taken = new Set([
      ...roles.map((r) => r.code.toLowerCase()),
      ...PLATFORM_ROLE_CODES,
      ...RESERVED_CLINIC_ROLE_CODES,
    ]);
    if (!taken.has(base)) return base;
    let n = 2;
    while (taken.has(`${base}_${n}`)) n++;
    return `${base}_${n}`;
  }

  private async view(m: EntityManager, id: number): Promise<ClinicRoleView> {
    const found = (await this.views(m)).find((r) => r.id === id);
    if (!found) throw new NotFoundException(PLATFORM_ROLE_ERRORS.notFound);
    return found;
  }

  private async views(m: EntityManager): Promise<ClinicRoleView[]> {
    const roles = (
      await m.getRepository(ClinicRole).find({ order: { id: 'ASC' } })
    ).filter((r) => !RESERVED_CLINIC_ROLE_CODES.includes(r.code));
    const links = await m.getRepository(ClinicRolePermission).find({
      relations: { permission: true },
      order: { permission_id: 'ASC' },
    });
    const counts: Array<{ role_id: number | string; total: number | string }> =
      await m
        .getRepository(ClinicMembershipRole)
        .createQueryBuilder('mr')
        .select('mr.clinic_role_id', 'role_id')
        .addSelect('COUNT(*)', 'total')
        .where('mr.status = :status', { status: 'active' })
        .groupBy('mr.clinic_role_id')
        .getRawMany();
    return roles.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      description: r.description,
      base: BASE_CLINIC_ROLE_CODES.includes(r.code),
      permissions: links
        .filter((l) => l.role_id === r.id)
        .map((l) => l.permission.code),
      members: Number(
        counts.find((c) => Number(c.role_id) === r.id)?.total ?? 0,
      ),
    }));
  }
}
