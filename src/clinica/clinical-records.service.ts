import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, In } from 'typeorm';
import { SecurityEventsService } from '../identidad/security-events.service';
import { ClinicPersona } from './entities/clinic-persona.entity';
import { Paciente } from './entities/paciente.entity';
import { Profesional } from './entities/profesional.entity';
import { Turno } from './entities/turno.entity';
import { Consulta } from './entities/consulta.entity';
import { PacienteAntecedentes } from './entities/paciente-antecedentes.entity';
import { isoDate } from './personas.service';
import type {
  BackgroundDto,
  CreateConsultationDto,
  UpdateConsultationDto,
} from './dto/clinical-records.dto';
import { CLINICAL_ISOLATION } from './clinical-transaction';

export const RECORD_ERRORS = {
  patient: { code: 'PATIENT_NOT_FOUND', message: 'Paciente no encontrado.' },
  consultation: {
    code: 'CONSULTATION_NOT_FOUND',
    message: 'Consulta no encontrada.',
  },
  noLink: {
    code: 'RECORDS_NO_PROFESSIONAL_LINK',
    message:
      'Para registrar consultas tu cuenta debe estar vinculada a una ficha profesional activa.',
  },
  notAuthor: {
    code: 'CONSULTATION_NOT_AUTHOR',
    message: 'Solo el profesional responsable puede modificar esta consulta.',
  },
  locked: {
    code: 'CONSULTATION_LOCKED',
    message: 'La consulta ya fue completada o anulada y no se puede modificar.',
  },
  evolution: {
    code: 'CONSULTATION_EVOLUTION_REQUIRED',
    message: 'Registrá la evolución antes de completar la consulta.',
  },
  appointment: {
    code: 'CONSULTATION_APPOINTMENT_INVALID',
    message:
      'El turno no corresponde a este paciente y profesional, o fue cancelado.',
  },
  appointmentUsed: {
    code: 'CONSULTATION_APPOINTMENT_USED',
    message: 'Ese turno ya tiene una consulta registrada.',
  },
  inactivePatient: {
    code: 'PATIENT_INACTIVE',
    message: 'El paciente está inactivo.',
  },
} as const;

/** Quién actúa: usuario y su ficha profesional propia (null si no está vinculado). */
export interface ClinicalActor {
  userId: number;
  membershipId: number;
}

const isDup = (e: unknown) => {
  const x = e as { code?: string; driverError?: { code?: string } };
  return x?.code === 'ER_DUP_ENTRY' || x?.driverError?.code === 'ER_DUP_ENTRY';
};

/**
 * OD-006 V4 — Ficha clínica (etapa 1). Dato clínico (N5): las rutas exigen
 * clinic.records.read / clinic.records.write (solo dentist en la matriz propuesta).
 *
 * - Lectura: cualquier profesional con permiso ve la ficha de pacientes de SU clínica
 *   (continuidad asistencial); cada lectura queda auditada.
 * - Escritura de consultas: solo como su ficha profesional propia (vinculada a la
 *   membresía, activa). Solo el autor edita, completa o anula; completada = inmutable.
 * - Todo filtra por el clinic_id del contexto; un id de otra clínica es 404.
 */
@Injectable()
export class ClinicalRecordsService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly events: SecurityEventsService,
  ) {}

  protected now(): Date {
    return new Date();
  }

  private async ownProfessional(
    m: EntityManager,
    clinicId: number,
    membershipId: number,
    lock = false,
  ) {
    return m.getRepository(Profesional).findOne({
      where: {
        clinic_id: clinicId,
        membership_id: membershipId,
        status: 'active',
      },
      ...(lock ? { lock: { mode: 'pessimistic_write' as const } } : {}),
    });
  }

  private async patient(
    m: EntityManager,
    clinicId: number,
    pacienteId: number,
  ) {
    const p = await m
      .getRepository(Paciente)
      .findOne({ where: { clinic_id: clinicId, id: pacienteId } });
    if (!p) throw new NotFoundException(RECORD_ERRORS.patient);
    return p;
  }

  async record(clinicId: number, pacienteId: number, actor: ClinicalActor) {
    const m = this.ds.manager;
    const pac = await this.patient(m, clinicId, pacienteId);
    const persona = await m
      .getRepository(ClinicPersona)
      .findOne({ where: { clinic_id: clinicId, id: pac.persona_id } });
    const antecedentes = await m
      .getRepository(PacienteAntecedentes)
      .findOne({ where: { clinic_id: clinicId, paciente_id: pacienteId } });
    const consultas = await m.getRepository(Consulta).find({
      where: { clinic_id: clinicId, paciente_id: pacienteId },
      order: { fecha_atencion: 'DESC', id: 'DESC' },
    });
    const own = await this.ownProfessional(m, clinicId, actor.membershipId);
    const profIds = [...new Set(consultas.map((c) => c.profesional_id))];
    const profs = profIds.length
      ? await m
          .getRepository(Profesional)
          .find({ where: { clinic_id: clinicId, id: In(profIds) } })
      : [];
    const profPersonas = profs.length
      ? await m.getRepository(ClinicPersona).find({
          where: {
            clinic_id: clinicId,
            id: In(profs.map((p) => p.persona_id)),
          },
        })
      : [];
    const profName = (id: number) => {
      const pr = profs.find((p) => p.id === id);
      const pe = profPersonas.find((x) => x.id === pr?.persona_id);
      return pe ? `${pe.nombre} ${pe.apellido}` : '';
    };

    // Turnos propios de este paciente que se pueden atender (sin consulta todavía).
    let turnosAtendibles: Array<{
      id: number;
      starts_at: string;
      status: string;
    }> = [];
    if (own) {
      const usados = new Set(
        consultas.map((c) => c.turno_id).filter((x): x is number => x !== null),
      );
      const desde = new Date(this.now().getTime() - 30 * 86400000);
      const hasta = new Date(this.now().getTime() + 86400000);
      const turnos = await m
        .getRepository(Turno)
        .createQueryBuilder('t')
        .where(
          't.clinic_id = :c AND t.paciente_id = :p AND t.profesional_id = :pr',
          { c: clinicId, p: pacienteId, pr: own.id },
        )
        .andWhere('t.status IN (:...st)', {
          st: ['scheduled', 'confirmed', 'attended'],
        })
        .andWhere('t.starts_at BETWEEN :desde AND :hasta', { desde, hasta })
        .orderBy('t.starts_at', 'DESC')
        .getMany();
      turnosAtendibles = turnos
        .filter((t) => !usados.has(t.id))
        .map((t) => ({
          id: t.id,
          starts_at: t.starts_at.toISOString(),
          status: t.status,
        }));
    }

    await this.events.record(m, {
      event_type: 'clinical_record.viewed',
      result: 'success',
      actor_user_id: actor.userId,
      clinic_id: clinicId,
      details: { paciente_id: pacienteId },
    });

    return {
      paciente: {
        id: pac.id,
        numero_ficha: pac.numero_ficha,
        status: pac.status,
        nombre: persona?.nombre ?? '',
        apellido: persona?.apellido ?? '',
        fecha_nacimiento: isoDate(persona?.fecha_nacimiento ?? null),
      },
      antecedentes: antecedentes
        ? {
            condiciones: antecedentes.condiciones ?? [],
            alergias: antecedentes.alergias,
            medicacion: antecedentes.medicacion,
            otros: antecedentes.otros,
            updated_at: antecedentes.updated_at,
          }
        : null,
      consultas: consultas.map((c) => ({
        id: c.id,
        fecha_atencion: c.fecha_atencion.toISOString(),
        motivo: c.motivo,
        evolucion: c.evolucion,
        observaciones: c.observaciones,
        status: c.status,
        turno_id: c.turno_id,
        void_reason: c.void_reason,
        completed_at: c.completed_at?.toISOString() ?? null,
        profesional: {
          id: c.profesional_id,
          nombre: profName(c.profesional_id),
        },
        es_autor: !!own && own.id === c.profesional_id,
      })),
      profesional_propio: own ? { id: own.id } : null,
      turnos_atendibles: turnosAtendibles,
    };
  }

  async saveBackground(
    clinicId: number,
    pacienteId: number,
    dto: BackgroundDto,
    actor: ClinicalActor,
  ) {
    await this.ds.transaction(CLINICAL_ISOLATION, async (m) => {
      await this.patient(m, clinicId, pacienteId);
      const repo = m.getRepository(PacienteAntecedentes);
      const condiciones = [...new Set(dto.condiciones)].sort();
      const data = {
        condiciones,
        alergias: dto.alergias ?? null,
        medicacion: dto.medicacion ?? null,
        otros: dto.otros ?? null,
        updated_by: actor.userId,
      };
      const current = await repo.findOne({
        where: { clinic_id: clinicId, paciente_id: pacienteId },
        lock: { mode: 'pessimistic_write' },
      });
      if (current)
        await repo.update({ clinic_id: clinicId, id: current.id }, data);
      else
        try {
          await repo.insert({
            clinic_id: clinicId,
            paciente_id: pacienteId,
            ...data,
          });
        } catch (e) {
          // Alta simultánea: la otra transacción ganó; se actualiza sobre su fila.
          if (!isDup(e)) throw e;
          await repo.update(
            { clinic_id: clinicId, paciente_id: pacienteId },
            data,
          );
        }
      await this.events.record(m, {
        event_type: 'clinical_record.background_updated',
        result: 'success',
        actor_user_id: actor.userId,
        clinic_id: clinicId,
        details: { paciente_id: pacienteId },
      });
    });
    return this.record(clinicId, pacienteId, actor);
  }

  async createConsultation(
    clinicId: number,
    pacienteId: number,
    dto: CreateConsultationDto,
    actor: ClinicalActor,
  ) {
    const id = await this.ds.transaction(CLINICAL_ISOLATION, async (m) => {
      // Mismo orden que reschedule para evitar el ciclo turno/profesional.
      const t = dto.turno_id
        ? await m.getRepository(Turno).findOne({
            where: { clinic_id: clinicId, id: dto.turno_id },
            lock: { mode: 'pessimistic_write' },
          })
        : null;
      const own = await this.ownProfessional(
        m,
        clinicId,
        actor.membershipId,
        true,
      );
      if (!own) throw new ForbiddenException(RECORD_ERRORS.noLink);
      const pac = await this.patient(m, clinicId, pacienteId);
      if (pac.status !== 'active')
        throw new UnprocessableEntityException(RECORD_ERRORS.inactivePatient);
      let fecha = this.now();
      if (dto.turno_id) {
        if (
          !t ||
          t.paciente_id !== pacienteId ||
          t.profesional_id !== own.id ||
          ['cancelled', 'no_show'].includes(t.status)
        )
          throw new UnprocessableEntityException(RECORD_ERRORS.appointment);
        fecha = t.starts_at;
      }
      try {
        const r = await m.getRepository(Consulta).insert({
          clinic_id: clinicId,
          paciente_id: pacienteId,
          profesional_id: own.id,
          turno_id: dto.turno_id ?? null,
          fecha_atencion: fecha,
          motivo: dto.motivo,
          evolucion: dto.evolucion ?? null,
          observaciones: dto.observaciones ?? null,
          status: 'in_progress',
          created_by: actor.userId,
        });
        const newId = Number((r.identifiers[0] as { id: number }).id);
        await this.events.record(m, {
          event_type: 'consultation.created',
          result: 'success',
          actor_user_id: actor.userId,
          clinic_id: clinicId,
          details: { paciente_id: pacienteId, consulta_id: newId },
        });
        return newId;
      } catch (e) {
        if (isDup(e))
          throw new ConflictException(RECORD_ERRORS.appointmentUsed);
        throw e;
      }
    });
    return this.one(clinicId, id);
  }

  /** Carga con bloqueo y verifica autoría (la ficha propia vinculada a la membresía). */
  private async authorConsultation(
    m: EntityManager,
    clinicId: number,
    consultaId: number,
    actor: ClinicalActor,
  ) {
    const c = await m.getRepository(Consulta).findOne({
      where: { clinic_id: clinicId, id: consultaId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!c) throw new NotFoundException(RECORD_ERRORS.consultation);
    const own = await this.ownProfessional(m, clinicId, actor.membershipId);
    if (!own || own.id !== c.profesional_id)
      throw new ForbiddenException(RECORD_ERRORS.notAuthor);
    return c;
  }

  async updateConsultation(
    clinicId: number,
    consultaId: number,
    dto: UpdateConsultationDto,
    actor: ClinicalActor,
  ) {
    await this.ds.transaction(CLINICAL_ISOLATION, async (m) => {
      const c = await this.authorConsultation(m, clinicId, consultaId, actor);
      if (c.status !== 'in_progress')
        throw new ConflictException(RECORD_ERRORS.locked);
      const changes: Partial<Consulta> = { updated_by: actor.userId };
      if (dto.motivo !== undefined) changes.motivo = dto.motivo;
      if (dto.evolucion !== undefined) changes.evolucion = dto.evolucion;
      if (dto.observaciones !== undefined)
        changes.observaciones = dto.observaciones;
      await m
        .getRepository(Consulta)
        .update({ clinic_id: clinicId, id: consultaId }, changes);
      await this.events.record(m, {
        event_type: 'consultation.updated',
        result: 'success',
        actor_user_id: actor.userId,
        clinic_id: clinicId,
        details: { paciente_id: c.paciente_id, consulta_id: consultaId },
      });
    });
    return this.one(clinicId, consultaId);
  }

  async completeConsultation(
    clinicId: number,
    consultaId: number,
    actor: ClinicalActor,
  ) {
    await this.ds.transaction(CLINICAL_ISOLATION, async (m) => {
      const c = await this.authorConsultation(m, clinicId, consultaId, actor);
      if (c.status !== 'in_progress')
        throw new ConflictException(RECORD_ERRORS.locked);
      if (!c.evolucion || !c.evolucion.trim())
        throw new UnprocessableEntityException(RECORD_ERRORS.evolution);
      await m.getRepository(Consulta).update(
        { clinic_id: clinicId, id: consultaId },
        {
          status: 'completed',
          completed_at: this.now(),
          updated_by: actor.userId,
        },
      );
      await this.events.record(m, {
        event_type: 'consultation.completed',
        result: 'success',
        actor_user_id: actor.userId,
        clinic_id: clinicId,
        details: { paciente_id: c.paciente_id, consulta_id: consultaId },
      });
    });
    return this.one(clinicId, consultaId);
  }

  async voidConsultation(
    clinicId: number,
    consultaId: number,
    reason: string,
    actor: ClinicalActor,
  ) {
    await this.ds.transaction(CLINICAL_ISOLATION, async (m) => {
      const c = await this.authorConsultation(m, clinicId, consultaId, actor);
      if (c.status === 'voided')
        throw new ConflictException(RECORD_ERRORS.locked);
      await m.getRepository(Consulta).update(
        { clinic_id: clinicId, id: consultaId },
        {
          status: 'voided',
          voided_at: this.now(),
          void_reason: reason,
          updated_by: actor.userId,
        },
      );
      await this.events.record(m, {
        event_type: 'consultation.voided',
        result: 'success',
        actor_user_id: actor.userId,
        clinic_id: clinicId,
        details: { paciente_id: c.paciente_id, consulta_id: consultaId },
      });
    });
    return this.one(clinicId, consultaId);
  }

  /**
   * Agenda: qué turnos ya tienen consulta (solo ids y estado, sin contenido clínico) para
   * mostrar "Ver consulta" en lugar de "Atender". Turnos de otra clínica no aparecen.
   */
  async consultasPorTurnos(clinicId: number, turnoIds: number[]) {
    if (!turnoIds.length) return [];
    const rows = await this.ds.getRepository(Consulta).find({
      where: { clinic_id: clinicId, turno_id: In(turnoIds) },
      select: { id: true, turno_id: true, paciente_id: true, status: true },
    });
    return rows.map((c) => ({
      turno_id: c.turno_id,
      consulta_id: c.id,
      paciente_id: c.paciente_id,
      status: c.status,
    }));
  }

  private async one(clinicId: number, consultaId: number) {
    const c = await this.ds
      .getRepository(Consulta)
      .findOne({ where: { clinic_id: clinicId, id: consultaId } });
    if (!c) throw new NotFoundException(RECORD_ERRORS.consultation);
    return {
      id: c.id,
      paciente_id: c.paciente_id,
      profesional_id: c.profesional_id,
      turno_id: c.turno_id,
      fecha_atencion: c.fecha_atencion.toISOString(),
      motivo: c.motivo,
      evolucion: c.evolucion,
      observaciones: c.observaciones,
      status: c.status,
      void_reason: c.void_reason,
    };
  }
}
