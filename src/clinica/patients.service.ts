import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Brackets, DataSource, EntityManager } from 'typeorm';
import { Clinic } from '../organizacion/entities/clinic.entity';
import { ClinicPersona } from './entities/clinic-persona.entity';
import { Paciente } from './entities/paciente.entity';
import {
  PersonasService,
  escapeLike,
  isDuplicate,
  publicPersona,
  type PublicPersona,
} from './personas.service';
import type {
  CreatePatientDto,
  ListQueryDto,
  UpdatePatientDto,
} from './dto/clinica.dto';

export const PATIENT_ERRORS = {
  notFound: { code: 'PATIENT_NOT_FOUND', message: 'Paciente no encontrado.' },
  exists: {
    code: 'PATIENT_EXISTS',
    message: 'Esta persona ya es paciente de la clínica.',
  },
  responsableSelf: {
    code: 'PATIENT_RESPONSIBLE_SELF',
    message: 'El responsable debe ser otra persona.',
  },
  responsableRelation: {
    code: 'PATIENT_RESPONSIBLE_RELATION_REQUIRED',
    message: 'Indicá la relación con el responsable.',
  },
} as const;

export interface PublicPatient {
  id: number;
  numero_ficha: number;
  status: string;
  persona: PublicPersona;
  responsable: { persona: PublicPersona; relacion: string } | null;
  created_at: Date;
}

/**
 * OD-006 V2 — Pacientes de la clínica del contexto. Un paciente no tiene cuenta.
 * - Alta: persona nueva o existente de la MISMA clínica + rol paciente, en una
 *   transacción; número de ficha correlativo por clínica (bloqueo de la fila clinics).
 * - Un id de otra clínica responde 404 (no revela existencia).
 */
@Injectable()
export class PatientsService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly personas: PersonasService,
  ) {}

  async create(
    clinicId: number,
    dto: CreatePatientDto,
    userId: number,
  ): Promise<PublicPatient> {
    const id = await this.ds.transaction(async (m) => {
      // Serializa el correlativo de ficha de ESTA clínica.
      await m.getRepository(Clinic).findOne({
        where: { id: clinicId },
        lock: { mode: 'pessimistic_write' },
      });
      const persona = dto.persona_id
        ? await this.personas.find(m, clinicId, dto.persona_id, true)
        : await this.personas.create(m, clinicId, dto.persona!, userId);
      const responsable = await this.responsable(
        m,
        clinicId,
        persona.id,
        dto.responsable_persona_id ?? null,
        dto.responsable_relacion ?? null,
      );
      const repo = m.getRepository(Paciente);
      const raw = await repo
        .createQueryBuilder('p')
        .select('COALESCE(MAX(p.numero_ficha), 0)', 'max')
        .where('p.clinic_id = :clinicId', { clinicId })
        .getRawOne<{ max: number | string }>();
      try {
        const saved = await repo.save(
          repo.create({
            clinic_id: clinicId,
            persona_id: persona.id,
            numero_ficha: Number(raw?.max ?? 0) + 1,
            status: 'active',
            ...responsable,
            created_by: userId,
          }),
        );
        return saved.id;
      } catch (error) {
        if (isDuplicate(error, 'uq_pacientes_clinic_persona'))
          throw new ConflictException(PATIENT_ERRORS.exists);
        throw error;
      }
    });
    return this.get(clinicId, id);
  }

  async update(
    clinicId: number,
    patientId: number,
    dto: UpdatePatientDto,
  ): Promise<PublicPatient> {
    await this.ds.transaction(async (m) => {
      const repo = m.getRepository(Paciente);
      const patient = await repo.findOne({
        where: { clinic_id: clinicId, id: patientId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!patient) throw new NotFoundException(PATIENT_ERRORS.notFound);
      if (dto.persona) {
        const persona = await this.personas.find(
          m,
          clinicId,
          patient.persona_id,
          true,
        );
        await this.personas.update(m, persona, dto.persona);
      }
      const changes: Partial<Paciente> = {};
      if (dto.responsable_persona_id !== undefined)
        Object.assign(
          changes,
          await this.responsable(
            m,
            clinicId,
            patient.persona_id,
            dto.responsable_persona_id,
            dto.responsable_relacion ?? null,
          ),
        );
      if (Object.keys(changes).length)
        await repo.update({ clinic_id: clinicId, id: patientId }, changes);
    });
    return this.get(clinicId, patientId);
  }

  /** Activar o desactivar (permiso clinic.patients.manage). Idempotente. */
  async setStatus(
    clinicId: number,
    patientId: number,
    status: 'active' | 'inactive',
  ) {
    const res = await this.ds
      .getRepository(Paciente)
      .update({ clinic_id: clinicId, id: patientId }, { status });
    if (!res.affected) throw new NotFoundException(PATIENT_ERRORS.notFound);
    return this.get(clinicId, patientId);
  }

  private async responsable(
    m: EntityManager,
    clinicId: number,
    personaId: number,
    responsableId: number | null,
    relacion: string | null,
  ): Promise<
    Pick<Paciente, 'responsable_persona_id' | 'responsable_relacion'>
  > {
    if (responsableId === null)
      return { responsable_persona_id: null, responsable_relacion: null };
    if (responsableId === personaId)
      throw new BadRequestException(PATIENT_ERRORS.responsableSelf);
    if (!relacion)
      throw new BadRequestException(PATIENT_ERRORS.responsableRelation);
    await this.personas.find(m, clinicId, responsableId);
    return {
      responsable_persona_id: responsableId,
      responsable_relacion: relacion,
    };
  }

  async get(clinicId: number, patientId: number): Promise<PublicPatient> {
    const patient = await this.ds
      .getRepository(Paciente)
      .findOne({ where: { clinic_id: clinicId, id: patientId } });
    if (!patient) throw new NotFoundException(PATIENT_ERRORS.notFound);
    const [out] = await this.hydrate(clinicId, [patient]);
    return out;
  }

  async list(clinicId: number, q: ListQueryDto) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const qb = this.ds
      .getRepository(Paciente)
      .createQueryBuilder('pa')
      .innerJoin(
        ClinicPersona,
        'pe',
        'pe.clinic_id = pa.clinic_id AND pe.id = pa.persona_id',
      )
      .where('pa.clinic_id = :clinicId', { clinicId });
    if (q.status) qb.andWhere('pa.status = :status', { status: q.status });
    if (q.q) {
      const term = q.q.replace(/\s+/g, ' ');
      const like = `%${escapeLike(term)}%`;
      const doc = term.replace(/[.\s]/g, '').toUpperCase();
      qb.andWhere(
        new Brackets((w) => {
          w.where('pe.nombre LIKE :like', { like })
            .orWhere('pe.apellido LIKE :like', { like })
            .orWhere("CONCAT(pe.nombre, ' ', pe.apellido) LIKE :like", { like })
            .orWhere("CONCAT(pe.apellido, ' ', pe.nombre) LIKE :like", { like })
            .orWhere('pe.documento_numero LIKE :doc', {
              doc: `${escapeLike(doc)}%`,
            });
          if (/^\d{1,9}$/.test(term))
            w.orWhere('pa.numero_ficha = :ficha', { ficha: Number(term) });
        }),
      );
    }
    // 1:1 con la persona: offset/limit simples (skip/take arma un DISTINCT que falla
    // al ordenar por la tabla unida sin relación).
    const total = await qb.getCount();
    const rows = await qb
      .orderBy('pe.apellido', 'ASC')
      .addOrderBy('pe.nombre', 'ASC')
      .addOrderBy('pa.id', 'ASC')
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
    rows: Paciente[],
  ): Promise<PublicPatient[]> {
    if (!rows.length) return [];
    const ids = [
      ...new Set(
        rows.flatMap((r) => [r.persona_id, r.responsable_persona_id ?? 0]),
      ),
    ].filter(Boolean);
    const personas = await this.ds.getRepository(ClinicPersona).find({
      where: ids.map((id) => ({ clinic_id: clinicId, id })),
      relations: { ciudadCatalogo: true },
    });
    const byId = new Map(personas.map((p) => [p.id, p]));
    return rows.map((r) => {
      const resp = r.responsable_persona_id
        ? byId.get(r.responsable_persona_id)
        : undefined;
      return {
        id: r.id,
        numero_ficha: r.numero_ficha,
        status: r.status,
        persona: publicPersona(byId.get(r.persona_id)!),
        responsable: resp
          ? {
              persona: publicPersona(resp),
              relacion: r.responsable_relacion ?? '',
            }
          : null,
        created_at: r.created_at,
      };
    });
  }
}
