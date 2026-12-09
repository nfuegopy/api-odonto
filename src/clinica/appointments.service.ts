import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Brackets, DataSource, EntityManager, In } from 'typeorm';
import { ClinicPersona } from './entities/clinic-persona.entity';
import { Paciente } from './entities/paciente.entity';
import { Profesional } from './entities/profesional.entity';
import { Turno, type AppointmentStatus } from './entities/turno.entity';
import type {
  AppointmentsQueryDto,
  CreateAppointmentDto,
  RescheduleAppointmentDto,
} from './dto/clinica.dto';

/** Estados que ocupan la agenda (un cancelado libera el horario). */
export const BLOCKING_STATUSES: AppointmentStatus[] = [
  'scheduled',
  'confirmed',
  'attended',
];
export const CLINIC_TIME_ZONE = 'America/Asuncion';
const MAX_RANGE_DAYS = 42;
const PAST_TOLERANCE_MS = 5 * 60 * 1000;

export const APPOINTMENT_ERRORS = {
  notFound: { code: 'APPOINTMENT_NOT_FOUND', message: 'Turno no encontrado.' },
  patient: {
    code: 'APPOINTMENT_PATIENT_INVALID',
    message: 'El paciente no existe o está inactivo en esta clínica.',
  },
  professional: {
    code: 'APPOINTMENT_PROFESSIONAL_INVALID',
    message: 'El profesional no existe o está inactivo en esta clínica.',
  },
  overlapProfessional: {
    code: 'APPOINTMENT_OVERLAP_PROFESSIONAL',
    message: 'El profesional ya tiene un turno en ese horario.',
  },
  overlapPatient: {
    code: 'APPOINTMENT_OVERLAP_PATIENT',
    message: 'El paciente ya tiene un turno en ese horario.',
  },
  past: {
    code: 'APPOINTMENT_IN_PAST',
    message: 'No se pueden agendar turnos en el pasado.',
  },
  transition: {
    code: 'APPOINTMENT_INVALID_TRANSITION',
    message: 'El turno no admite ese cambio en su estado actual.',
  },
  notStarted: {
    code: 'APPOINTMENT_NOT_STARTED',
    message: 'La asistencia se registra cuando llega la hora del turno.',
  },
  range: {
    code: 'APPOINTMENT_RANGE_INVALID',
    message: 'Rango de fechas inválido (máximo 6 semanas).',
  },
} as const;

/** Transiciones permitidas: origen → destinos. */
const TRANSITIONS: Record<AppointmentStatus, AppointmentStatus[]> = {
  scheduled: ['confirmed', 'cancelled', 'attended', 'no_show'],
  confirmed: ['scheduled', 'cancelled', 'attended', 'no_show'],
  cancelled: [],
  attended: [],
  no_show: [],
};

/**
 * OD-006 V3 — Agenda de la clínica del contexto. Instantes en UTC; la interfaz muestra
 * America/Asuncion. Sin superposición por profesional ni por paciente, también con
 * solicitudes concurrentes: dentro de la transacción se bloquean (FOR UPDATE) las filas
 * del profesional y del paciente —siempre en ese orden, sin ciclos— y recién entonces se
 * buscan intervalos que se crucen (inicio < fin_nuevo AND fin > inicio_nuevo).
 */
@Injectable()
export class AppointmentsService {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  protected now(): Date {
    return new Date();
  }

  async list(clinicId: number, q: AppointmentsQueryDto) {
    const from = new Date(q.from);
    const to = new Date(q.to);
    if (
      !(to > from) ||
      to.getTime() - from.getTime() > MAX_RANGE_DAYS * 86400000
    )
      throw new BadRequestException(APPOINTMENT_ERRORS.range);
    const qb = this.ds
      .getRepository(Turno)
      .createQueryBuilder('t')
      .where('t.clinic_id = :clinicId', { clinicId })
      .andWhere('t.starts_at < :to AND t.ends_at > :from', { from, to });
    if (q.profesional_id)
      qb.andWhere('t.profesional_id = :pid', { pid: q.profesional_id });
    if (q.paciente_id)
      qb.andWhere('t.paciente_id = :paid', { paid: q.paciente_id });
    const rows = await qb
      .orderBy('t.starts_at', 'ASC')
      .addOrderBy('t.id', 'ASC')
      .getMany();
    return this.hydrate(clinicId, rows);
  }

  async get(clinicId: number, id: number) {
    const t = await this.ds
      .getRepository(Turno)
      .findOne({ where: { clinic_id: clinicId, id } });
    if (!t) throw new NotFoundException(APPOINTMENT_ERRORS.notFound);
    return (await this.hydrate(clinicId, [t]))[0];
  }

  async create(clinicId: number, dto: CreateAppointmentDto, userId: number) {
    const { start, end } = this.interval(dto.starts_at, dto.duracion_min);
    const id = await this.ds.transaction(async (m) => {
      await this.lockParticipants(
        m,
        clinicId,
        dto.profesional_id,
        dto.paciente_id,
      );
      await this.assertFree(
        m,
        clinicId,
        dto.profesional_id,
        dto.paciente_id,
        start,
        end,
      );
      const repo = m.getRepository(Turno);
      const saved = await repo.save(
        repo.create({
          clinic_id: clinicId,
          paciente_id: dto.paciente_id,
          profesional_id: dto.profesional_id,
          starts_at: start,
          ends_at: end,
          status: 'scheduled',
          motivo: dto.motivo ?? null,
          cancel_reason: null,
          cancelled_at: null,
          created_by: userId,
          updated_by: null,
        }),
      );
      return saved.id;
    });
    return this.get(clinicId, id);
  }

  async reschedule(
    clinicId: number,
    id: number,
    dto: RescheduleAppointmentDto,
    userId: number,
  ) {
    const { start, end } = this.interval(dto.starts_at, dto.duracion_min);
    await this.ds.transaction(async (m) => {
      const current = await this.findForUpdate(m, clinicId, id);
      if (!['scheduled', 'confirmed'].includes(current.status))
        throw new ConflictException(APPOINTMENT_ERRORS.transition);
      const profesionalId = dto.profesional_id ?? current.profesional_id;
      await this.lockParticipants(
        m,
        clinicId,
        profesionalId,
        current.paciente_id,
      );
      await this.assertFree(
        m,
        clinicId,
        profesionalId,
        current.paciente_id,
        start,
        end,
        id,
      );
      // Reprogramar vuelve a "agendado": la confirmación era para el horario anterior.
      await m.getRepository(Turno).update(
        { clinic_id: clinicId, id },
        {
          starts_at: start,
          ends_at: end,
          profesional_id: profesionalId,
          status: 'scheduled',
          updated_by: userId,
        },
      );
    });
    return this.get(clinicId, id);
  }

  async transition(
    clinicId: number,
    id: number,
    to: Exclude<AppointmentStatus, 'scheduled'>,
    userId: number,
    reason: string | null = null,
  ) {
    await this.ds.transaction(async (m) => {
      const current = await this.findForUpdate(m, clinicId, id);
      if (!TRANSITIONS[current.status].includes(to))
        throw new ConflictException(APPOINTMENT_ERRORS.transition);
      if (
        (to === 'attended' || to === 'no_show') &&
        current.starts_at.getTime() > this.now().getTime()
      )
        throw new ConflictException(APPOINTMENT_ERRORS.notStarted);
      await m.getRepository(Turno).update(
        { clinic_id: clinicId, id },
        {
          status: to,
          updated_by: userId,
          ...(to === 'cancelled'
            ? { cancelled_at: this.now(), cancel_reason: reason }
            : {}),
        },
      );
    });
    return this.get(clinicId, id);
  }

  private interval(startsAt: string, minutes: number) {
    const start = new Date(startsAt);
    if (Number.isNaN(start.getTime()))
      throw new BadRequestException(APPOINTMENT_ERRORS.range);
    if (start.getTime() < this.now().getTime() - PAST_TOLERANCE_MS)
      throw new UnprocessableEntityException(APPOINTMENT_ERRORS.past);
    start.setUTCSeconds(0, 0);
    return { start, end: new Date(start.getTime() + minutes * 60000) };
  }

  private async findForUpdate(m: EntityManager, clinicId: number, id: number) {
    const t = await m.getRepository(Turno).findOne({
      where: { clinic_id: clinicId, id },
      lock: { mode: 'pessimistic_write' },
    });
    if (!t) throw new NotFoundException(APPOINTMENT_ERRORS.notFound);
    return t;
  }

  /** Bloqueo en orden fijo (profesional → paciente) y validación de pertenencia/estado. */
  private async lockParticipants(
    m: EntityManager,
    clinicId: number,
    profesionalId: number,
    pacienteId: number,
  ) {
    const prof = await m.getRepository(Profesional).findOne({
      where: { clinic_id: clinicId, id: profesionalId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!prof || prof.status !== 'active')
      throw new UnprocessableEntityException(APPOINTMENT_ERRORS.professional);
    const pac = await m.getRepository(Paciente).findOne({
      where: { clinic_id: clinicId, id: pacienteId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!pac || pac.status !== 'active')
      throw new UnprocessableEntityException(APPOINTMENT_ERRORS.patient);
  }

  private async assertFree(
    m: EntityManager,
    clinicId: number,
    profesionalId: number,
    pacienteId: number,
    start: Date,
    end: Date,
    excludeId?: number,
  ) {
    const qb = m
      .getRepository(Turno)
      .createQueryBuilder('t')
      .select(['t.id', 't.profesional_id', 't.paciente_id'])
      .where('t.clinic_id = :clinicId', { clinicId })
      .andWhere('t.status IN (:...blocking)', { blocking: BLOCKING_STATUSES })
      .andWhere('t.starts_at < :end AND t.ends_at > :start', { start, end })
      .andWhere(
        new Brackets((w) =>
          w
            .where('t.profesional_id = :pr', { pr: profesionalId })
            .orWhere('t.paciente_id = :pa', { pa: pacienteId }),
        ),
      );
    if (excludeId) qb.andWhere('t.id <> :excludeId', { excludeId });
    const clash = await qb.getMany();
    if (clash.some((c) => c.profesional_id === profesionalId))
      throw new ConflictException(APPOINTMENT_ERRORS.overlapProfessional);
    if (clash.length)
      throw new ConflictException(APPOINTMENT_ERRORS.overlapPatient);
  }

  private async hydrate(clinicId: number, rows: Turno[]) {
    if (!rows.length) return [];
    const pacientes = await this.ds.getRepository(Paciente).find({
      where: {
        clinic_id: clinicId,
        id: In([...new Set(rows.map((r) => r.paciente_id))]),
      },
    });
    const profesionales = await this.ds.getRepository(Profesional).find({
      where: {
        clinic_id: clinicId,
        id: In([...new Set(rows.map((r) => r.profesional_id))]),
      },
    });
    const personaIds = [
      ...new Set([...pacientes, ...profesionales].map((x) => x.persona_id)),
    ];
    const personas = await this.ds
      .getRepository(ClinicPersona)
      .find({ where: { clinic_id: clinicId, id: In(personaIds) } });
    const name = (pid?: number) => {
      const p = personas.find((x) => x.id === pid);
      return p ? `${p.nombre} ${p.apellido}` : '';
    };
    return rows.map((r) => {
      const pa = pacientes.find((x) => x.id === r.paciente_id);
      const pr = profesionales.find((x) => x.id === r.profesional_id);
      return {
        id: r.id,
        starts_at: r.starts_at.toISOString(),
        ends_at: r.ends_at.toISOString(),
        duracion_min: Math.round(
          (r.ends_at.getTime() - r.starts_at.getTime()) / 60000,
        ),
        status: r.status,
        motivo: r.motivo,
        cancel_reason: r.cancel_reason,
        paciente: {
          id: r.paciente_id,
          numero_ficha: pa?.numero_ficha ?? null,
          nombre: name(pa?.persona_id),
        },
        profesional: {
          id: r.profesional_id,
          nombre: name(pr?.persona_id),
          especialidad: pr?.especialidad ?? null,
        },
      };
    });
  }
}
