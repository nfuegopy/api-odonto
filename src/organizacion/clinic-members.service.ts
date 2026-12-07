import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Clinic } from './entities/clinic.entity';
import { ClinicRole } from './entities/clinic-role.entity';
import {
  ClinicMembership,
  type ClinicMembershipStatus,
} from './entities/clinic-membership.entity';
import { ClinicMembershipRole } from './entities/clinic-membership-role.entity';
import { Usuario } from '../gestion/usuarios/entities/usuario.entity';
import { Persona } from '../gestion/personas/entities/persona.entity';
import { SecurityEventsService } from '../identidad/security-events.service';

export interface PublicMember {
  membership_id: number;
  user: { id: number; email: string; nombre: string; apellido: string };
  status: ClinicMembershipStatus;
  roles: Array<{ code: string; name: string; status: 'active' | 'revoked' }>;
  created_at: Date;
}

/**
 * OD-006 — Miembros de una clínica (vista administrativa: cuentas y roles, sin datos
 * clínicos). Revocar:
 * - membresía `revoked` + roles `revoked` (no se borra nada: historial intacto);
 * - incrementa authz_version de la membresía y del usuario: el JWT vigente deja de
 *   servir en la petición siguiente;
 * - idempotente; auditado en security_events dentro de la misma transacción.
 */
@Injectable()
export class ClinicMembersService {
  constructor(
    @InjectRepository(ClinicMembership)
    private readonly memberships: Repository<ClinicMembership>,
    private readonly events: SecurityEventsService,
  ) {}

  protected now(): Date {
    return new Date();
  }

  async list(clinicId: number): Promise<PublicMember[]> {
    const m = this.memberships.manager;
    const clinic = await m
      .getRepository(Clinic)
      .findOne({ where: { id: clinicId } });
    if (!clinic) throw new NotFoundException('Clínica no encontrada.');
    const rows = await this.memberships.find({
      where: { clinic_id: clinicId },
      order: { id: 'ASC' },
    });
    if (!rows.length) return [];
    const users = await m.getRepository(Usuario).find({
      where: { id: In(rows.map((r) => r.user_id)) },
      loadEagerRelations: false,
    });
    const personas = await m.getRepository(Persona).find({
      where: { id: In(users.map((u) => u.persona_id)) },
      loadEagerRelations: false,
    });
    const roleRows = await m.getRepository(ClinicMembershipRole).find({
      where: { clinic_id: clinicId, membership_id: In(rows.map((r) => r.id)) },
    });
    const catalog = await m.getRepository(ClinicRole).find({
      where: {
        id: In([...new Set(roleRows.map((r) => r.clinic_role_id))].concat([0])),
      },
    });
    return rows.map((r) => {
      const u = users.find((x) => x.id === r.user_id);
      const p = personas.find((x) => x.id === u?.persona_id);
      return {
        membership_id: r.id,
        user: {
          id: r.user_id,
          email: u?.email ?? '',
          nombre: p?.nombre ?? '',
          apellido: p?.apellido ?? '',
        },
        status: r.status,
        roles: roleRows
          .filter((x) => x.membership_id === r.id)
          .map((x) => {
            const role = catalog.find((c) => c.id === x.clinic_role_id);
            return {
              code: role?.code ?? '?',
              name: role?.name ?? '?',
              status: x.status,
            };
          }),
        created_at: r.created_at,
      };
    });
  }

  async revoke(
    clinicId: number,
    membershipId: number,
    actorUserId: number,
  ): Promise<{ membership_id: number; status: ClinicMembershipStatus }> {
    const at = this.now();
    return this.memberships.manager.transaction(async (m) => {
      const repo = m.getRepository(ClinicMembership);
      // Búsqueda SIEMPRE por (clinic_id, id): un id de otra clínica es "no encontrado".
      const membership = await repo.findOne({
        where: { id: membershipId, clinic_id: clinicId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!membership)
        throw new NotFoundException('Miembro no encontrado en esta clínica.');
      if (membership.status === 'revoked')
        return { membership_id: membership.id, status: membership.status };
      await repo.update(
        { id: membership.id, clinic_id: clinicId },
        {
          status: 'revoked',
          revoked_at: at,
          authz_version: () => 'authz_version + 1',
        },
      );
      await m.getRepository(ClinicMembershipRole).update(
        {
          clinic_id: clinicId,
          membership_id: membership.id,
          status: 'active',
        },
        { status: 'revoked', revoked_at: at },
      );
      await m
        .getRepository(Usuario)
        .update(
          { id: membership.user_id },
          { authz_version: () => 'authz_version + 1' },
        );
      await this.events.record(m, {
        event_type: 'membership.revoked',
        result: 'success',
        actor_user_id: actorUserId,
        subject_user_id: membership.user_id,
        clinic_id: clinicId,
      });
      return { membership_id: membership.id, status: 'revoked' as const };
    });
  }
}
