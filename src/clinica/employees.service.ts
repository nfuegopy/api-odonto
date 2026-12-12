import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, In } from 'typeorm';
import { ClinicEmployee } from '../organizacion/entities/clinic-employee.entity';
import { ClinicMembership } from '../organizacion/entities/clinic-membership.entity';
import { ClinicMembershipRole } from '../organizacion/entities/clinic-membership-role.entity';
import { ClinicRole } from '../organizacion/entities/clinic-role.entity';
import { UserPlatformRole } from '../identidad/entities/user-platform-role.entity';
import { evaluateEmployeeMembershipRevocation } from '../organizacion/membership-revocation-policy';
import { Usuario } from '../gestion/usuarios/entities/usuario.entity';
import { SecurityEventsService } from '../identidad/security-events.service';
import { ClinicPersona } from './entities/clinic-persona.entity';
import {
  PersonasService,
  escapeLike,
  isDuplicate,
  publicPersona,
  type PublicPersona,
} from './personas.service';
import type {
  CreateEmployeeDto,
  ListQueryDto,
  UpdateEmployeeDto,
} from './dto/clinica.dto';

export function normalizeEmployeeCode(v: string): string {
  return v.trim().toUpperCase();
}

export const EMPLOYEE_ERRORS = {
  notFound: { code: 'EMPLOYEE_NOT_FOUND', message: 'Empleado no encontrado.' },
  exists: {
    code: 'EMPLOYEE_EXISTS',
    message: 'Esta persona ya tiene una ficha laboral en esta clínica.',
  },
  codeTaken: {
    code: 'EMPLOYEE_CODE_EXISTS',
    message: 'Ya existe un empleado con ese código en esta clínica.',
  },
  membershipTaken: {
    code: 'EMPLOYEE_MEMBERSHIP_TAKEN',
    message: 'Esa cuenta ya está vinculada a otro empleado de la clínica.',
  },
  membershipInvalid: {
    code: 'EMPLOYEE_MEMBERSHIP_INVALID',
    message: 'La cuenta indicada no es un miembro activo de esta clínica.',
  },
  personaAlreadyLinked: {
    code: 'EMPLOYEE_PERSONA_ALREADY_LINKED',
    message:
      'Este empleado ya está vinculado a una persona y no puede reasignarse.',
  },
  personaRequiredForEdit: {
    code: 'EMPLOYEE_PERSONA_REQUIRED',
    message:
      'Este empleado no tiene persona vinculada. Vinculá primero una persona existente con persona_id.',
  },
  revokeDecisionRequired: {
    code: 'EMPLOYEE_REVOKE_DECISION_REQUIRED',
    message:
      'Este empleado tiene acceso activo en esta clínica. Indicá explícitamente si querés revocar también su acceso (revoke_membership).',
  },
  revokeSelfForbidden: {
    code: 'EMPLOYEE_REVOKE_SELF_FORBIDDEN',
    message:
      'No podés revocar tu propia membresía desde Empleados. Podés desactivar solo la ficha laboral o gestionarlo desde Plataforma.',
  },
  revokeProtectedRole: {
    code: 'EMPLOYEE_REVOKE_PROTECTED_ROLE',
    message:
      'Desde Empleados solo se puede revocar acceso de personal administrativo (Recepción). Odontólogos, administradores de clínica y cuentas de plataforma deben gestionarse desde Plataforma.',
  },
} as const;

export interface PublicEmployee {
  id: number;
  employee_code: string;
  display_name: string;
  status: string;
  persona_id: number | null;
  membership_id: number | null;
  persona: PublicPersona | null;
  created_at: Date;
}

/**
 * Empleados de la clínica del contexto (recepción, asistentes, personal).
 * - Puede existir sin cuenta de usuario (`membership_id` nullable).
 * - Registrar o vincular un empleado NUNCA crea usuarios, membresías, invitaciones
 *   ni permisos automáticamente.
 * - Reutiliza `clinic_personas` mediante FK compuesta `(clinic_id, persona_id)`.
 * - H-04: desactivar un empleado con membresía activa exige decisión explícita
 *   (`revoke_membership`) sobre revocar o conservar el acceso en ESTA clínica.
 * - H-06: permite vincular explícitamente un empleado legado (`persona_id NULL`)
 *   con una `clinic_persona` de la misma clínica sin ignorar `persona` ni reasignar.
 * - H-10: registra eventos en `security_events` (solo IDs y estados, sin PII).
 * - H-11: `list()` devuelve `{ data, total, page, limit, totalPages }`.
 */
@Injectable()
export class EmployeesService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly personas: PersonasService,
    private readonly events: SecurityEventsService,
  ) {}

  async create(clinicId: number, dto: CreateEmployeeDto, actorUserId: number) {
    const id = await this.ds.transaction(async (m) => {
      const persona = dto.persona_id
        ? await this.personas.find(m, clinicId, dto.persona_id, true)
        : await this.personas.create(m, clinicId, dto.persona!, actorUserId);
      let linkedUserId: number | null = null;
      if (dto.membership_id) {
        const mem = await this.assertMembership(m, clinicId, dto.membership_id);
        linkedUserId = mem.user_id;
      }
      const displayName =
        dto.display_name?.trim() || `${persona.nombre} ${persona.apellido}`.trim();
      const repo = m.getRepository(ClinicEmployee);
      try {
        const saved = await repo.save(
          repo.create({
            clinic_id: clinicId,
            persona_id: persona.id,
            membership_id: dto.membership_id ?? null,
            employee_code: normalizeEmployeeCode(dto.employee_code),
            display_name: displayName,
            status: 'active',
          }),
        );
        await this.events.record(m, {
          event_type: 'employee.created',
          result: 'success',
          actor_user_id: actorUserId,
          subject_user_id: linkedUserId,
          clinic_id: clinicId,
          details: {
            employee_id: saved.id,
            persona_id: persona.id,
            reused_persona: Boolean(dto.persona_id),
            has_membership: Boolean(dto.membership_id),
          },
        });
        if (dto.membership_id) {
          await this.events.record(m, {
            event_type: 'employee.membership_linked',
            result: 'success',
            actor_user_id: actorUserId,
            subject_user_id: linkedUserId,
            clinic_id: clinicId,
            details: {
              employee_id: saved.id,
              membership_id: dto.membership_id,
            },
          });
        }
        return saved.id;
      } catch (error) {
        throw this.mapDuplicate(error);
      }
    });
    return this.get(clinicId, id);
  }

  async update(
    clinicId: number,
    id: number,
    dto: UpdateEmployeeDto,
    actorUserId: number,
  ) {
    await this.ds.transaction(async (m) => {
      const repo = m.getRepository(ClinicEmployee);
      const emp = await repo.findOne({
        where: { clinic_id: clinicId, id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!emp) throw new NotFoundException(EMPLOYEE_ERRORS.notFound);

      const changes: Partial<ClinicEmployee> = {};
      let linkedPersonaId: number | null = null;

      // H-06: vinculación explícita de empleado legado (`persona_id NULL`).
      if (dto.persona_id !== undefined) {
        if (emp.persona_id !== null) {
          if (emp.persona_id !== dto.persona_id) {
            throw new ConflictException(EMPLOYEE_ERRORS.personaAlreadyLinked);
          }
        } else {
          const persona = await this.personas.find(
            m,
            clinicId,
            dto.persona_id,
            true,
          );
          changes.persona_id = persona.id;
          linkedPersonaId = persona.id;
        }
      }

      // Prohibido ignorar silenciosamente `dto.persona` cuando el empleado no tiene persona_id.
      if (dto.persona) {
        const targetPersonaId = emp.persona_id ?? linkedPersonaId;
        if (!targetPersonaId) {
          throw new BadRequestException(EMPLOYEE_ERRORS.personaRequiredForEdit);
        }
        const persona = await this.personas.find(
          m,
          clinicId,
          targetPersonaId,
          true,
        );
        await this.personas.update(m, persona, dto.persona);
      }

      if (dto.employee_code !== undefined) {
        changes.employee_code = normalizeEmployeeCode(dto.employee_code);
      }
      if (dto.display_name !== undefined) {
        changes.display_name = dto.display_name.trim();
      }

      let membershipEvent:
        | {
            type: 'employee.membership_linked' | 'employee.membership_unlinked';
            membership_id: number;
            subject_user_id: number | null;
          }
        | null = null;

      if (dto.membership_id !== undefined && dto.membership_id !== emp.membership_id) {
        if (dto.membership_id !== null) {
          const mem = await this.assertMembership(
            m,
            clinicId,
            dto.membership_id,
            emp.id,
          );
          membershipEvent = {
            type: 'employee.membership_linked',
            membership_id: dto.membership_id,
            subject_user_id: mem.user_id,
          };
        } else if (emp.membership_id !== null) {
          const prevMem = await m.getRepository(ClinicMembership).findOne({
            where: { clinic_id: clinicId, id: emp.membership_id },
          });
          membershipEvent = {
            type: 'employee.membership_unlinked',
            membership_id: emp.membership_id,
            subject_user_id: prevMem?.user_id ?? null,
          };
        }
        changes.membership_id = dto.membership_id;
      }

      if (Object.keys(changes).length) {
        try {
          await repo.update({ clinic_id: clinicId, id }, changes);
        } catch (error) {
          throw this.mapDuplicate(error);
        }
      }

      if (linkedPersonaId !== null) {
        await this.events.record(m, {
          event_type: 'employee.persona_linked',
          result: 'success',
          actor_user_id: actorUserId,
          clinic_id: clinicId,
          details: { employee_id: emp.id, persona_id: linkedPersonaId },
        });
      }

      if (membershipEvent) {
        await this.events.record(m, {
          event_type: membershipEvent.type,
          result: 'success',
          actor_user_id: actorUserId,
          subject_user_id: membershipEvent.subject_user_id,
          clinic_id: clinicId,
          details: {
            employee_id: emp.id,
            membership_id: membershipEvent.membership_id,
          },
        });
      }
    });
    return this.get(clinicId, id);
  }

  async setStatus(
    clinicId: number,
    id: number,
    status: 'active' | 'inactive',
    actorUserId: number,
    revokeMembership?: boolean,
  ): Promise<PublicEmployee & { membership_revoked?: boolean }> {
    let membershipRevoked = false;

    await this.ds.transaction(async (m) => {
      const repo = m.getRepository(ClinicEmployee);
      const emp = await repo.findOne({
        where: { clinic_id: clinicId, id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!emp) throw new NotFoundException(EMPLOYEE_ERRORS.notFound);

      let subjectUserId: number | null = null;
      const previousStatus = emp.status;

      if (status === 'inactive' && emp.membership_id !== null) {
        const memRepo = m.getRepository(ClinicMembership);
        const membership = await memRepo.findOne({
          where: { clinic_id: clinicId, id: emp.membership_id },
          lock: { mode: 'pessimistic_write' },
        });
        if (membership && membership.status === 'active') {
          subjectUserId = membership.user_id;
          if (revokeMembership === undefined) {
            throw new UnprocessableEntityException(
              EMPLOYEE_ERRORS.revokeDecisionRequired,
            );
          }
          if (revokeMembership) {
            // N-01: política centralizada — nunca autorrevocación, nunca roles de
            // plataforma, y solo membresías cuyos roles activos sean administrativos.
            const platformRoles = await m
              .getRepository(UserPlatformRole)
              .find({
                where: { user_id: membership.user_id, status: 'active' },
                take: 1,
              });
            const activeRoleRows = await m
              .getRepository(ClinicMembershipRole)
              .find({
                where: {
                  clinic_id: clinicId,
                  membership_id: membership.id,
                  status: 'active',
                },
              });
            const activeRoleIds = activeRoleRows.map((r) => r.clinic_role_id);
            const activeRoles = activeRoleIds.length
              ? await m.getRepository(ClinicRole).find({
                  where: { id: In(activeRoleIds) },
                })
              : [];
            const decision = evaluateEmployeeMembershipRevocation({
              actorUserId,
              targetUserId: membership.user_id,
              hasPlatformRole: platformRoles.length > 0,
              activeClinicRoleCodes: activeRoles.map((r) => r.code),
            });
            if (!decision.allowed) {
              throw new ForbiddenException(
                decision.reason === 'self'
                  ? EMPLOYEE_ERRORS.revokeSelfForbidden
                  : EMPLOYEE_ERRORS.revokeProtectedRole,
              );
            }

            const at = new Date();
            await memRepo.update(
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
            membershipRevoked = true;
          }
        }
      }

      await repo.update({ clinic_id: clinicId, id }, { status });

      await this.events.record(m, {
        event_type: 'employee.status_changed',
        result: 'success',
        actor_user_id: actorUserId,
        subject_user_id: subjectUserId,
        clinic_id: clinicId,
        details: {
          employee_id: emp.id,
          previous_status: previousStatus,
          status,
          membership_revoked: membershipRevoked,
        },
      });
    });

    const updated = await this.get(clinicId, id);
    return { ...updated, membership_revoked: membershipRevoked };
  }

  async get(clinicId: number, id: number): Promise<PublicEmployee> {
    const emp = await this.ds
      .getRepository(ClinicEmployee)
      .findOne({ where: { clinic_id: clinicId, id } });
    if (!emp) throw new NotFoundException(EMPLOYEE_ERRORS.notFound);
    const persona = emp.persona_id
      ? await this.ds
          .getRepository(ClinicPersona)
          .findOne({ where: { clinic_id: clinicId, id: emp.persona_id } })
      : null;
    return this.format(emp, persona);
  }

  async list(clinicId: number, q: ListQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const qb = this.ds
      .getRepository(ClinicEmployee)
      .createQueryBuilder('e')
      .where('e.clinic_id = :clinicId', { clinicId });
    if (q.status) qb.andWhere('e.status = :status', { status: q.status });
    if (q.q) {
      const term = `%${escapeLike(q.q)}%`;
      qb.andWhere(
        "(e.display_name LIKE :term ESCAPE '\\\\' OR e.employee_code LIKE :term ESCAPE '\\\\')",
        { term },
      );
    }
    const [rows, total] = await qb
      .orderBy('e.display_name', 'ASC')
      .addOrderBy('e.id', 'ASC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();
    const personaIds = rows
      .map((r) => r.persona_id)
      .filter((x): x is number => x !== null);
    const personas = personaIds.length
      ? await this.ds.getRepository(ClinicPersona).find({
          where: personaIds.map((id) => ({ clinic_id: clinicId, id })),
        })
      : [];
    const byId = new Map(personas.map((p) => [p.id, p]));
    return {
      data: rows.map((r) =>
        this.format(r, r.persona_id ? byId.get(r.persona_id) ?? null : null),
      ),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  private async assertMembership(
    m: EntityManager,
    clinicId: number,
    membershipId: number,
    currentEmployeeId?: number,
  ): Promise<ClinicMembership> {
    const mem = await m.getRepository(ClinicMembership).findOne({
      where: { clinic_id: clinicId, id: membershipId, status: 'active' },
    });
    if (!mem)
      throw new UnprocessableEntityException(EMPLOYEE_ERRORS.membershipInvalid);
    const taken = await m.getRepository(ClinicEmployee).findOne({
      where: { clinic_id: clinicId, membership_id: membershipId },
    });
    if (taken && taken.id !== currentEmployeeId)
      throw new ConflictException(EMPLOYEE_ERRORS.membershipTaken);
    return mem;
  }

  private mapDuplicate(error: unknown) {
    if (isDuplicate(error, 'uq_clinic_employees_clinic_persona'))
      return new ConflictException(EMPLOYEE_ERRORS.exists);
    if (isDuplicate(error, 'uq_clinic_employees_clinic_employee_code'))
      return new ConflictException(EMPLOYEE_ERRORS.codeTaken);
    if (isDuplicate(error, 'uq_clinic_employees_clinic_membership'))
      return new ConflictException(EMPLOYEE_ERRORS.membershipTaken);
    return error;
  }

  private format(
    e: ClinicEmployee,
    p: ClinicPersona | null,
  ): PublicEmployee {
    return {
      id: e.id,
      employee_code: e.employee_code,
      display_name: e.display_name,
      status: e.status,
      persona_id: e.persona_id,
      membership_id: e.membership_id,
      persona: p ? publicPersona(p) : null,
      created_at: e.created_at,
    };
  }
}
