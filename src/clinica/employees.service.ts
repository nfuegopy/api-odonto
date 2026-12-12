import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { ClinicEmployee } from '../organizacion/entities/clinic-employee.entity';
import { ClinicMembership } from '../organizacion/entities/clinic-membership.entity';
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
 */
@Injectable()
export class EmployeesService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly personas: PersonasService,
  ) {}

  async create(clinicId: number, dto: CreateEmployeeDto, userId: number) {
    const id = await this.ds.transaction(async (m) => {
      const persona = dto.persona_id
        ? await this.personas.find(m, clinicId, dto.persona_id, true)
        : await this.personas.create(m, clinicId, dto.persona!, userId);
      if (dto.membership_id) {
        await this.assertMembership(m, clinicId, dto.membership_id);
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
        return saved.id;
      } catch (error) {
        throw this.mapDuplicate(error);
      }
    });
    return this.get(clinicId, id);
  }

  async update(clinicId: number, id: number, dto: UpdateEmployeeDto) {
    await this.ds.transaction(async (m) => {
      const repo = m.getRepository(ClinicEmployee);
      const emp = await repo.findOne({
        where: { clinic_id: clinicId, id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!emp) throw new NotFoundException(EMPLOYEE_ERRORS.notFound);
      if (dto.persona && emp.persona_id) {
        const persona = await this.personas.find(
          m,
          clinicId,
          emp.persona_id,
          true,
        );
        await this.personas.update(m, persona, dto.persona);
      }
      const changes: Partial<ClinicEmployee> = {};
      if (dto.employee_code !== undefined) {
        changes.employee_code = normalizeEmployeeCode(dto.employee_code);
      }
      if (dto.display_name !== undefined) {
        changes.display_name = dto.display_name.trim();
      }
      if (dto.membership_id !== undefined) {
        if (dto.membership_id !== null) {
          await this.assertMembership(m, clinicId, dto.membership_id, emp.id);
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
    });
    return this.get(clinicId, id);
  }

  async setStatus(
    clinicId: number,
    id: number,
    status: 'active' | 'inactive',
  ): Promise<PublicEmployee> {
    const repo = this.ds.getRepository(ClinicEmployee);
    const emp = await repo.findOne({ where: { clinic_id: clinicId, id } });
    if (!emp) throw new NotFoundException(EMPLOYEE_ERRORS.notFound);
    await repo.update({ clinic_id: clinicId, id }, { status });
    return this.get(clinicId, id);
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
      items: rows.map((r) =>
        this.format(r, r.persona_id ? byId.get(r.persona_id) ?? null : null),
      ),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  private async assertMembership(
    m: EntityManager,
    clinicId: number,
    membershipId: number,
    currentEmployeeId?: number,
  ) {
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
