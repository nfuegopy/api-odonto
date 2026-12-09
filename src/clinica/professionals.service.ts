import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Brackets, DataSource, EntityManager } from 'typeorm';
import { ClinicMembership } from '../organizacion/entities/clinic-membership.entity';
import { ClinicPersona } from './entities/clinic-persona.entity';
import { Profesional } from './entities/profesional.entity';
import {
  PersonasService,
  escapeLike,
  isDuplicate,
  publicPersona,
  type PublicPersona,
} from './personas.service';
import type {
  CreateProfessionalDto,
  ListQueryDto,
  UpdateProfessionalDto,
} from './dto/clinica.dto';

export function normalizeLicense(v: string | null | undefined): string | null {
  if (typeof v !== 'string') return null;
  const n = v.trim().toUpperCase();
  return n === '' ? null : n;
}

export const PROFESSIONAL_ERRORS = {
  notFound: {
    code: 'PROFESSIONAL_NOT_FOUND',
    message: 'Profesional no encontrado.',
  },
  exists: {
    code: 'PROFESSIONAL_EXISTS',
    message: 'Esta persona ya es profesional de la clínica.',
  },
  matricula: {
    code: 'PROFESSIONAL_LICENSE_EXISTS',
    message: 'Ya existe un profesional con esa matrícula en esta clínica.',
  },
  membershipTaken: {
    code: 'PROFESSIONAL_MEMBERSHIP_TAKEN',
    message: 'Esa cuenta ya está vinculada a otro profesional de la clínica.',
  },
  membershipInvalid: {
    code: 'PROFESSIONAL_MEMBERSHIP_INVALID',
    message: 'La cuenta indicada no es un miembro activo de esta clínica.',
  },
} as const;

export interface PublicProfessional {
  id: number;
  matricula: string | null;
  especialidad: string;
  status: string;
  membership_id: number | null;
  persona: PublicPersona;
}

/**
 * OD-006 V2 — Profesionales de la clínica del contexto. Puede existir sin cuenta;
 * la vinculación con una cuenta es explícita (membership_id de la MISMA clínica, activa)
 * y no concede permisos: los permisos salen de los roles de la membresía.
 */
@Injectable()
export class ProfessionalsService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly personas: PersonasService,
  ) {}

  async create(clinicId: number, dto: CreateProfessionalDto, userId: number) {
    const id = await this.ds.transaction(async (m) => {
      const persona = dto.persona_id
        ? await this.personas.find(m, clinicId, dto.persona_id, true)
        : await this.personas.create(m, clinicId, dto.persona!, userId);
      if (dto.membership_id)
        await this.assertMembership(m, clinicId, dto.membership_id);
      const repo = m.getRepository(Profesional);
      try {
        const saved = await repo.save(
          repo.create({
            clinic_id: clinicId,
            persona_id: persona.id,
            matricula: normalizeLicense(dto.matricula),
            especialidad: dto.especialidad,
            membership_id: dto.membership_id ?? null,
            status: 'active',
            created_by: userId,
          }),
        );
        return saved.id;
      } catch (error) {
        throw this.mapDuplicate(error);
      }
    });
    return this.get(clinicId, id);
  }

  async update(clinicId: number, id: number, dto: UpdateProfessionalDto) {
    await this.ds.transaction(async (m) => {
      const repo = m.getRepository(Profesional);
      const prof = await repo.findOne({
        where: { clinic_id: clinicId, id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!prof) throw new NotFoundException(PROFESSIONAL_ERRORS.notFound);
      if (dto.persona) {
        const persona = await this.personas.find(
          m,
          clinicId,
          prof.persona_id,
          true,
        );
        await this.personas.update(m, persona, dto.persona);
      }
      const changes: Partial<Profesional> = {};
      if (dto.matricula !== undefined)
        changes.matricula = normalizeLicense(dto.matricula);
      if (dto.especialidad) changes.especialidad = dto.especialidad;
      if (dto.membership_id !== undefined) {
        if (dto.membership_id !== null)
          await this.assertMembership(m, clinicId, dto.membership_id);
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

  /** Activar o desactivar (clinic.professionals.write). Un inactivo no recibe turnos nuevos. */
  async setStatus(clinicId: number, id: number, status: 'active' | 'inactive') {
    const res = await this.ds
      .getRepository(Profesional)
      .update({ clinic_id: clinicId, id }, { status });
    if (!res.affected)
      throw new NotFoundException(PROFESSIONAL_ERRORS.notFound);
    return this.get(clinicId, id);
  }

  private async assertMembership(
    m: EntityManager,
    clinicId: number,
    membershipId: number,
  ) {
    const ok = await m.getRepository(ClinicMembership).count({
      where: { clinic_id: clinicId, id: membershipId, status: 'active' },
    });
    if (!ok)
      throw new UnprocessableEntityException(
        PROFESSIONAL_ERRORS.membershipInvalid,
      );
  }

  private mapDuplicate(error: unknown): unknown {
    if (isDuplicate(error, 'uq_profesionales_clinic_persona'))
      return new ConflictException(PROFESSIONAL_ERRORS.exists);
    if (isDuplicate(error, 'uq_profesionales_clinic_matricula'))
      return new ConflictException(PROFESSIONAL_ERRORS.matricula);
    if (isDuplicate(error, 'uq_profesionales_clinic_membership'))
      return new ConflictException(PROFESSIONAL_ERRORS.membershipTaken);
    return error;
  }

  async get(clinicId: number, id: number): Promise<PublicProfessional> {
    const prof = await this.ds
      .getRepository(Profesional)
      .findOne({ where: { clinic_id: clinicId, id } });
    if (!prof) throw new NotFoundException(PROFESSIONAL_ERRORS.notFound);
    const [out] = await this.hydrate(clinicId, [prof]);
    return out;
  }

  async list(clinicId: number, q: ListQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 50;
    const qb = this.ds
      .getRepository(Profesional)
      .createQueryBuilder('pr')
      .innerJoin(
        ClinicPersona,
        'pe',
        'pe.clinic_id = pr.clinic_id AND pe.id = pr.persona_id',
      )
      .where('pr.clinic_id = :clinicId', { clinicId });
    if (q.status) qb.andWhere('pr.status = :status', { status: q.status });
    if (q.q) {
      const like = `%${escapeLike(q.q)}%`;
      qb.andWhere(
        new Brackets((w) =>
          w
            .where('pe.nombre LIKE :like', { like })
            .orWhere('pe.apellido LIKE :like', { like })
            .orWhere("CONCAT(pe.nombre, ' ', pe.apellido) LIKE :like", { like })
            .orWhere('pr.matricula LIKE :like', { like }),
        ),
      );
    }
    // 1:1 con la persona: offset/limit simples (skip/take arma un DISTINCT que falla
    // al ordenar por la tabla unida sin relación).
    const total = await qb.getCount();
    const rows = await qb
      .orderBy('pe.apellido', 'ASC')
      .addOrderBy('pe.nombre', 'ASC')
      .addOrderBy('pr.id', 'ASC')
      .offset((page - 1) * limit)
      .limit(limit)
      .getMany();
    return {
      data: await this.hydrate(clinicId, rows),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  private async hydrate(
    clinicId: number,
    rows: Profesional[],
  ): Promise<PublicProfessional[]> {
    if (!rows.length) return [];
    const personas = await this.ds.getRepository(ClinicPersona).find({
      where: rows.map((r) => ({ clinic_id: clinicId, id: r.persona_id })),
    });
    return rows.map((r) => ({
      id: r.id,
      matricula: r.matricula,
      especialidad: r.especialidad,
      status: r.status,
      membership_id: r.membership_id,
      persona: publicPersona(personas.find((p) => p.id === r.persona_id)!),
    }));
  }
}
