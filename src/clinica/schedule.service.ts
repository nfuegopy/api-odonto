import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, In } from 'typeorm';
import { ClinicAgendaSettings } from './entities/clinic-agenda-settings.entity';
import { ProfesionalHorario } from './entities/profesional-horario.entity';
import { Profesional } from './entities/profesional.entity';
import { Turno } from './entities/turno.entity';

export interface AgendaSettings {
  default_duration_min: number;
  slot_step_min: number;
  utc_offset_min: number;
  configured: boolean;
}

export interface ScheduleBlock {
  dia_semana: number;
  hora_inicio: string; // 'HH:MM'
  hora_fin: string; // 'HH:MM'
}

/** Paraguay: UTC-3 todo el año desde 2024 (sin horario de verano). */
export const DEFAULT_SETTINGS: AgendaSettings = {
  default_duration_min: 30,
  slot_step_min: 15,
  utc_offset_min: -180,
  configured: false,
};

export const SCHEDULE_ERRORS = {
  overlap: {
    code: 'SCHEDULE_BLOCKS_OVERLAP',
    message: 'Hay bloques de horario que se superponen el mismo día.',
  },
  invalid: {
    code: 'SCHEDULE_BLOCK_INVALID',
    message:
      'Cada bloque necesita un día y una hora de fin posterior a la de inicio.',
  },
  professional: {
    code: 'PROFESSIONAL_NOT_FOUND',
    message: 'Profesional no encontrado.',
  },
} as const;

const isMissingTable = (e: unknown) => {
  const x = e as { code?: string; driverError?: { code?: string } };
  return (
    x?.code === 'ER_NO_SUCH_TABLE' ||
    x?.driverError?.code === 'ER_NO_SUCH_TABLE'
  );
};
const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};
const toHHMM = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/**
 * OD-006 V3b — Horarios de atención y configuración de agenda.
 *
 * Las horas de los bloques son locales de la clínica; un instante UTC se pasa a hora
 * local con el desplazamiento FIJO de la clínica (utc_offset_min), sin depender de la
 * base de zonas del proceso. Sin la migración 11 todo degrada a "sin restricción" con
 * la configuración por defecto (la agenda sigue funcionando).
 */
@Injectable()
export class ScheduleService {
  private readonly logger = new Logger(ScheduleService.name);

  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  async settings(
    clinicId: number,
    m: EntityManager = this.ds.manager,
  ): Promise<AgendaSettings> {
    try {
      const row = await m
        .getRepository(ClinicAgendaSettings)
        .findOne({ where: { clinic_id: clinicId } });
      return row
        ? {
            default_duration_min: row.default_duration_min,
            slot_step_min: row.slot_step_min,
            utc_offset_min: row.utc_offset_min,
            configured: true,
          }
        : { ...DEFAULT_SETTINGS };
    } catch (e) {
      if (isMissingTable(e)) return { ...DEFAULT_SETTINGS };
      throw e;
    }
  }

  /** Requiere la migración 11 (sin ella el interceptor responde 503). */
  async saveSettings(
    clinicId: number,
    data: { default_duration_min: number; slot_step_min: number },
    userId: number,
  ): Promise<AgendaSettings> {
    const repo = this.ds.getRepository(ClinicAgendaSettings);
    const current = await this.settings(clinicId);
    await repo.save(
      repo.create({
        clinic_id: clinicId,
        default_duration_min: data.default_duration_min,
        slot_step_min: data.slot_step_min,
        utc_offset_min: current.utc_offset_min,
        updated_by: userId,
      }),
    );
    return this.settings(clinicId);
  }

  async blocks(
    clinicId: number,
    profesionalId: number,
    m: EntityManager = this.ds.manager,
  ): Promise<ScheduleBlock[] | null> {
    try {
      const rows = await m.getRepository(ProfesionalHorario).find({
        where: { clinic_id: clinicId, profesional_id: profesionalId },
        order: { dia_semana: 'ASC', hora_inicio: 'ASC' },
      });
      return rows.map((r) => ({
        dia_semana: r.dia_semana,
        hora_inicio: r.hora_inicio.slice(0, 5),
        hora_fin: r.hora_fin.slice(0, 5),
      }));
    } catch (e) {
      if (isMissingTable(e)) return null; // migración 11 sin aplicar
      throw e;
    }
  }

  /** Lectura del horario de un profesional de la clínica (404 si es ajeno). */
  async schedule(clinicId: number, profesionalId: number) {
    const prof = await this.ds
      .getRepository(Profesional)
      .count({ where: { clinic_id: clinicId, id: profesionalId } });
    if (!prof) throw new NotFoundException(SCHEDULE_ERRORS.professional);
    const blocks = await this.blocks(clinicId, profesionalId);
    return {
      profesional_id: profesionalId,
      bloques: blocks ?? [],
      disponible: blocks !== null,
    };
  }

  /**
   * Reemplaza el horario semanal en una transacción. Bloquea la fila del profesional:
   * se serializa con las reservas (que bloquean la misma fila), así una reserva nunca
   * se valida contra un horario a medio cambiar.
   */
  async replaceSchedule(
    clinicId: number,
    profesionalId: number,
    bloques: ScheduleBlock[],
    userId: number,
  ) {
    const norm = bloques.map((b) => ({
      ...b,
      ini: toMin(b.hora_inicio),
      fin: toMin(b.hora_fin),
    }));
    for (const b of norm)
      if (!(b.dia_semana >= 1 && b.dia_semana <= 7) || !(b.fin > b.ini))
        throw new BadRequestException(SCHEDULE_ERRORS.invalid);
    for (const a of norm)
      for (const b of norm)
        if (
          a !== b &&
          a.dia_semana === b.dia_semana &&
          a.ini < b.fin &&
          b.ini < a.fin
        )
          throw new BadRequestException(SCHEDULE_ERRORS.overlap);
    await this.ds.transaction(async (m) => {
      const prof = await m.getRepository(Profesional).findOne({
        where: { clinic_id: clinicId, id: profesionalId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!prof) throw new NotFoundException(SCHEDULE_ERRORS.professional);
      const repo = m.getRepository(ProfesionalHorario);
      await repo.delete({ clinic_id: clinicId, profesional_id: profesionalId });
      if (norm.length)
        await repo.insert(
          norm.map((b) => ({
            clinic_id: clinicId,
            profesional_id: profesionalId,
            dia_semana: b.dia_semana,
            hora_inicio: `${b.hora_inicio}:00`,
            hora_fin: `${b.hora_fin}:00`,
            created_by: userId,
          })),
        );
    });
    return this.schedule(clinicId, profesionalId);
  }

  /** Instante UTC → día ISO y minutos locales de la clínica. */
  static local(instant: Date, offsetMin: number) {
    const l = new Date(instant.getTime() + offsetMin * 60000);
    const dow = l.getUTCDay() === 0 ? 7 : l.getUTCDay();
    return {
      dia: dow,
      min: l.getUTCHours() * 60 + l.getUTCMinutes(),
      fecha: l.toISOString().slice(0, 10),
    };
  }

  /**
   * ¿El turno entra completo en un bloque del día? Sin bloques configurados (o sin
   * migración 11) no hay restricción. Debe llamarse dentro de la transacción de reserva,
   * con la fila del profesional ya bloqueada.
   */
  async fits(
    m: EntityManager,
    clinicId: number,
    profesionalId: number,
    start: Date,
    end: Date,
  ) {
    const blocks = await this.blocks(clinicId, profesionalId, m);
    if (!blocks || !blocks.length) return { configured: false, ok: true };
    const { utc_offset_min } = await this.settings(clinicId, m);
    const a = ScheduleService.local(start, utc_offset_min);
    const b = ScheduleService.local(end, utc_offset_min);
    const endMin =
      b.fecha === a.fecha
        ? b.min
        : b.min === 0 && b.fecha > a.fecha
          ? 1440
          : -1;
    const ok =
      endMin > 0 &&
      blocks.some(
        (x) =>
          x.dia_semana === a.dia &&
          toMin(x.hora_inicio) <= a.min &&
          endMin <= toMin(x.hora_fin),
      );
    return { configured: true, ok };
  }

  /**
   * Horarios libres de un profesional en una fecha local: dentro de sus bloques, cada
   * `slot_step_min`, sin cruzar turnos que ocupan la agenda y sin horarios pasados.
   */
  async availability(
    clinicId: number,
    profesionalId: number,
    fecha: string,
    duracion: number | undefined,
    now: Date,
  ) {
    const settings = await this.settings(clinicId);
    const dur = duracion ?? settings.default_duration_min;
    const blocks = await this.blocks(clinicId, profesionalId);
    const day = new Date(`${fecha}T00:00:00Z`);
    const dia = day.getUTCDay() === 0 ? 7 : day.getUTCDay();
    const base = {
      fecha,
      duracion_min: dur,
      slot_step_min: settings.slot_step_min,
      configurado: !!blocks?.length,
    };
    if (!blocks?.length)
      return {
        ...base,
        horarios: [] as Array<{ hora: string; starts_at: string }>,
      };
    const offsetMs = settings.utc_offset_min * 60000;
    const dayStartUtc = new Date(day.getTime() - offsetMs);
    const busy = await this.ds
      .getRepository(Turno)
      .createQueryBuilder('t')
      .where('t.clinic_id = :clinicId AND t.profesional_id = :pid', {
        clinicId,
        pid: profesionalId,
      })
      .andWhere('t.status IN (:...st)', {
        st: ['scheduled', 'confirmed', 'attended'],
      })
      .andWhere('t.starts_at < :to AND t.ends_at > :from', {
        from: dayStartUtc,
        to: new Date(dayStartUtc.getTime() + 86400000),
      })
      .getMany();
    const horarios: Array<{ hora: string; starts_at: string }> = [];
    for (const b of blocks.filter((x) => x.dia_semana === dia)) {
      for (
        let t = toMin(b.hora_inicio);
        t + dur <= toMin(b.hora_fin);
        t += settings.slot_step_min
      ) {
        const s = new Date(dayStartUtc.getTime() + t * 60000);
        const e = new Date(s.getTime() + dur * 60000);
        if (s.getTime() < now.getTime()) continue;
        if (busy.some((x) => x.starts_at < e && x.ends_at > s)) continue;
        horarios.push({ hora: toHHMM(t), starts_at: s.toISOString() });
      }
    }
    return { ...base, horarios };
  }

  /** Profesionales con horario cargado (para avisos en la interfaz). */
  async configuredProfessionals(
    clinicId: number,
    ids: number[],
  ): Promise<number[]> {
    if (!ids.length) return [];
    try {
      const rows = await this.ds
        .getRepository(ProfesionalHorario)
        .createQueryBuilder('h')
        .select('DISTINCT h.profesional_id', 'id')
        .where('h.clinic_id = :clinicId', { clinicId })
        .andWhere({ profesional_id: In(ids) })
        .getRawMany<{ id: number | string }>();
      return rows.map((r) => Number(r.id));
    } catch (e) {
      if (isMissingTable(e)) return [];
      throw e;
    }
  }

  protected warnMissing() {
    this.logger.warn(
      'Migración 11 sin aplicar: agenda sin restricción horaria.',
    );
  }
}
