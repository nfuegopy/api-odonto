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
import type { ClinicalActor } from './clinical-records.service';
import type {
  CreatePeriodontogramDto,
  SavePeriodontogramDto,
} from './dto/periodontogram.dto';
import { ClinicPersona } from './entities/clinic-persona.entity';
import { Consulta } from './entities/consulta.entity';
import { Paciente } from './entities/paciente.entity';
import {
  PERIO_SITIOS,
  Periodontograma,
  PeriodontogramaPieza,
  PeriodontogramaSitio,
} from './entities/periodontograma.entity';
import { Profesional } from './entities/profesional.entity';
import { ownProfessional } from './odontogram.service';
import { attachmentLevel, normalizeTeeth } from './periodontogram.rules';

export const PERIO_ERRORS = {
  patient: { code: 'PATIENT_NOT_FOUND', message: 'Paciente no encontrado.' },
  notFound: {
    code: 'PERIO_NOT_FOUND',
    message: 'Evaluación periodontal no encontrada.',
  },
  inactivePatient: {
    code: 'PATIENT_INACTIVE',
    message: 'El paciente está inactivo.',
  },
  noLink: {
    code: 'RECORDS_NO_PROFESSIONAL_LINK',
    message:
      'Para registrar un periodontograma tu cuenta debe estar vinculada a una ficha profesional activa.',
  },
  notAuthor: {
    code: 'PERIO_NOT_AUTHOR',
    message:
      'Solo el profesional responsable puede modificar esta evaluación periodontal.',
  },
  locked: {
    code: 'PERIO_LOCKED',
    message:
      'La evaluación ya fue finalizada o anulada y no se puede modificar.',
  },
  voided: { code: 'PERIO_VOIDED', message: 'La evaluación ya está anulada.' },
  version: {
    code: 'PERIO_VERSION_CONFLICT',
    message:
      'La evaluación se modificó en otra pantalla. Recargá la página antes de guardar.',
  },
  draftExists: {
    code: 'PERIO_DRAFT_EXISTS',
    message:
      'Ya tenés una evaluación en borrador para este paciente. Finalizala o anulala antes de crear otra.',
  },
  empty: {
    code: 'PERIO_EMPTY',
    message: 'Registrá al menos un dato antes de finalizar la evaluación.',
  },
  future: {
    code: 'PERIO_DATE_FUTURE',
    message: 'La fecha de la evaluación no puede ser futura.',
  },
  consultation: {
    code: 'CONSULTATION_INVALID',
    message: 'La consulta no corresponde a este paciente o no es tuya.',
  },
} as const;

/** Tolerancia al reloj del equipo del usuario. */
const CLOCK_SKEW_MS = 5 * 60 * 1000;

interface SummaryRow {
  id: number | string;
  sondaje: number | string;
  sondaje_max: number | string | null;
  sangrado: number | string;
  sangrado_si: number | string | null;
  placa: number | string;
  placa_si: number | string | null;
  supuracion: number | string;
  supuracion_si: number | string | null;
}

const bit = (v: boolean | null | undefined) =>
  v === null || v === undefined ? null : v ? 1 : 0;
const bool = (v: number | null) => (v === null ? null : Number(v) === 1);
const num = (v: number | string | null | undefined) => Number(v ?? 0);

/** Conteos sobre sitios REGISTRADOS: un sitio sin dato no cuenta como negativo. */
const summaryOf = (r?: SummaryRow) => ({
  sitios_sondados: num(r?.sondaje),
  sondaje_max: r && r.sondaje_max !== null ? Number(r.sondaje_max) : null,
  sangrado: { con: num(r?.sangrado_si), registrados: num(r?.sangrado) },
  placa: { con: num(r?.placa_si), registrados: num(r?.placa) },
  supuracion: { con: num(r?.supuracion_si), registrados: num(r?.supuracion) },
});

/**
 * Periodontograma. Módulo propio: no lee ni escribe tablas del Odontograma (solo comparte
 * las funciones de numeración FDI y de ficha profesional propia).
 *
 * - Cada evaluación es independiente. Solo su autor guarda, finaliza o anula.
 * - Finalizada: inmutable. Anulada: sigue en el historial con motivo. No hay borrado.
 * - Todo filtra por el clinic_id del contexto; un id de otra clínica es 404.
 */
@Injectable()
export class PeriodontogramService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly events: SecurityEventsService,
  ) {}

  protected now(): Date {
    return new Date();
  }

  async list(clinicId: number, pacienteId: number, actor: ClinicalActor) {
    const m = this.ds.manager;
    const paciente = await m
      .getRepository(Paciente)
      .findOne({ where: { clinic_id: clinicId, id: pacienteId } });
    if (!paciente) throw new NotFoundException(PERIO_ERRORS.patient);
    const rows = await m.getRepository(Periodontograma).find({
      where: { clinic_id: clinicId, paciente_id: pacienteId },
      order: { evaluado_at: 'DESC', id: 'DESC' },
    });
    const own = await ownProfessional(m, clinicId, actor.membershipId);
    const names = await this.professionalNames(
      m,
      clinicId,
      rows.map((r) => r.profesional_id),
    );
    const summaries = await this.summaries(
      m,
      clinicId,
      rows.map((r) => r.id),
    );
    await this.audit(m, 'periodontogram.viewed', clinicId, actor, {
      paciente_id: pacienteId,
    });
    return {
      evaluaciones: rows.map((r) => ({
        ...this.header(r, names, own?.id),
        resumen: summaries.get(r.id) ?? summaryOf(),
      })),
      profesional_propio: own ? { id: own.id } : null,
    };
  }

  async view(clinicId: number, id: number, actor: ClinicalActor) {
    const m = this.ds.manager;
    const r = await this.find(m, clinicId, id);
    await this.audit(m, 'periodontogram.viewed', clinicId, actor, {
      paciente_id: r.paciente_id,
      periodontograma_id: id,
    });
    return this.detail(m, r, actor);
  }

  async create(
    clinicId: number,
    pacienteId: number,
    dto: CreatePeriodontogramDto,
    actor: ClinicalActor,
  ) {
    const id = await this.ds.transaction(async (m) => {
      // Bloquear al paciente serializa dos altas simultáneas (doble clic). Va antes de toda
      // lectura: con innodb_snapshot_isolation (MariaDB 11.6+) leer primero y bloquear
      // después puede fallar con el error 1020.
      const paciente = await m.getRepository(Paciente).findOne({
        where: { clinic_id: clinicId, id: pacienteId },
        lock: { mode: 'pessimistic_write' },
      });
      const own = await ownProfessional(m, clinicId, actor.membershipId);
      if (!own) throw new ForbiddenException(PERIO_ERRORS.noLink);
      if (!paciente) throw new NotFoundException(PERIO_ERRORS.patient);
      if (paciente.status !== 'active')
        throw new UnprocessableEntityException(PERIO_ERRORS.inactivePatient);
      const repo = m.getRepository(Periodontograma);
      // Lectura con bloqueo: ve el borrador que otra transacción acaba de confirmar.
      const draft = await repo.findOne({
        where: {
          clinic_id: clinicId,
          paciente_id: pacienteId,
          profesional_id: own.id,
          estado: 'draft',
        },
        lock: { mode: 'pessimistic_write' },
      });
      if (draft) throw new ConflictException(PERIO_ERRORS.draftExists);
      if (dto.consulta_id) {
        const c = await m
          .getRepository(Consulta)
          .findOne({ where: { clinic_id: clinicId, id: dto.consulta_id } });
        if (
          !c ||
          c.paciente_id !== pacienteId ||
          c.profesional_id !== own.id ||
          c.status === 'voided'
        )
          throw new UnprocessableEntityException(PERIO_ERRORS.consultation);
      }
      const inserted = await repo.insert({
        clinic_id: clinicId,
        paciente_id: pacienteId,
        profesional_id: own.id,
        consulta_id: dto.consulta_id ?? null,
        evaluado_at: this.evaluationDate(dto.evaluado_at),
        estado: 'draft',
        observaciones: null,
        version: 1,
        created_by: actor.userId,
      });
      const newId = Number((inserted.identifiers[0] as { id: number }).id);
      await this.audit(m, 'periodontogram.created', clinicId, actor, {
        paciente_id: pacienteId,
        periodontograma_id: newId,
      });
      return newId;
    });
    return this.detailOf(clinicId, id, actor);
  }

  async save(
    clinicId: number,
    id: number,
    dto: SavePeriodontogramDto,
    actor: ClinicalActor,
  ) {
    await this.ds.transaction(async (m) => {
      const r = await this.authorDraft(m, clinicId, id, dto.version, actor);
      const piezas = normalizeTeeth(dto.piezas);
      const evaluado_at = this.evaluationDate(dto.evaluado_at);
      const key = { clinic_id: clinicId, periodontograma_id: id };
      // Solo en borrador: se reemplaza el contenido completo de la evaluación.
      await m.getRepository(PeriodontogramaSitio).delete(key);
      await m.getRepository(PeriodontogramaPieza).delete(key);
      if (piezas.length)
        await m.getRepository(PeriodontogramaPieza).insert(
          piezas.map((p) => ({
            ...key,
            pieza: p.pieza,
            estado: p.estado,
            movilidad: p.movilidad,
            furca_v: p.furca_v ?? null,
            furca_l: p.furca_l ?? null,
            furca_m: p.furca_m ?? null,
            furca_d: p.furca_d ?? null,
            nota: p.nota,
          })),
        );
      const sitios = piezas.flatMap((p) =>
        p.sitios.map((s) => ({
          ...key,
          pieza: p.pieza,
          sitio: s.sitio,
          sondaje: s.sondaje ?? null,
          recesion: s.recesion ?? null,
          sangrado: bit(s.sangrado),
          placa: bit(s.placa),
          supuracion: bit(s.supuracion),
        })),
      );
      if (sitios.length)
        await m.getRepository(PeriodontogramaSitio).insert(sitios);
      await m.getRepository(Periodontograma).update(
        { clinic_id: clinicId, id },
        {
          evaluado_at,
          observaciones: dto.observaciones ?? null,
          version: r.version + 1,
          updated_by: actor.userId,
        },
      );
      await this.audit(m, 'periodontogram.updated', clinicId, actor, {
        paciente_id: r.paciente_id,
        periodontograma_id: id,
        piezas: piezas.length,
        sitios: sitios.length,
      });
    });
    return this.detailOf(clinicId, id, actor);
  }

  async finalize(
    clinicId: number,
    id: number,
    version: number,
    actor: ClinicalActor,
  ) {
    await this.ds.transaction(async (m) => {
      const r = await this.authorDraft(m, clinicId, id, version, actor);
      const teeth = await m.getRepository(PeriodontogramaPieza).count({
        where: { clinic_id: clinicId, periodontograma_id: id },
      });
      if (!teeth) throw new UnprocessableEntityException(PERIO_ERRORS.empty);
      await m.getRepository(Periodontograma).update(
        { clinic_id: clinicId, id },
        {
          estado: 'final',
          finalizado_at: this.now(),
          finalizado_by: actor.userId,
          version: r.version + 1,
          updated_by: actor.userId,
        },
      );
      await this.audit(m, 'periodontogram.finalized', clinicId, actor, {
        paciente_id: r.paciente_id,
        periodontograma_id: id,
      });
    });
    return this.detailOf(clinicId, id, actor);
  }

  async void(
    clinicId: number,
    id: number,
    motivo: string,
    actor: ClinicalActor,
  ) {
    await this.ds.transaction(async (m) => {
      const r = await this.authorLocked(m, clinicId, id, actor);
      if (r.estado === 'voided')
        throw new ConflictException(PERIO_ERRORS.voided);
      await m.getRepository(Periodontograma).update(
        { clinic_id: clinicId, id },
        {
          estado: 'voided',
          anulado_at: this.now(),
          anulado_by: actor.userId,
          motivo_anulacion: motivo,
          version: r.version + 1,
          updated_by: actor.userId,
        },
      );
      await this.audit(m, 'periodontogram.voided', clinicId, actor, {
        paciente_id: r.paciente_id,
        periodontograma_id: id,
      });
    });
    return this.detailOf(clinicId, id, actor);
  }

  // ---------------------------------------------------------------- internos

  private evaluationDate(iso?: string): Date {
    const now = this.now();
    if (!iso) return now;
    const date = new Date(iso);
    if (date.getTime() > now.getTime() + CLOCK_SKEW_MS)
      throw new UnprocessableEntityException(PERIO_ERRORS.future);
    return date;
  }

  private audit(
    m: EntityManager,
    event_type:
      | 'periodontogram.viewed'
      | 'periodontogram.created'
      | 'periodontogram.updated'
      | 'periodontogram.finalized'
      | 'periodontogram.voided',
    clinicId: number,
    actor: ClinicalActor,
    details: Record<string, number>,
  ) {
    return this.events.record(m, {
      event_type,
      result: 'success',
      actor_user_id: actor.userId,
      clinic_id: clinicId,
      details,
    });
  }

  private async find(m: EntityManager, clinicId: number, id: number) {
    const r = await m
      .getRepository(Periodontograma)
      .findOne({ where: { clinic_id: clinicId, id } });
    if (!r) throw new NotFoundException(PERIO_ERRORS.notFound);
    return r;
  }

  private async authorLocked(
    m: EntityManager,
    clinicId: number,
    id: number,
    actor: ClinicalActor,
  ) {
    const r = await m.getRepository(Periodontograma).findOne({
      where: { clinic_id: clinicId, id },
      lock: { mode: 'pessimistic_write' },
    });
    if (!r) throw new NotFoundException(PERIO_ERRORS.notFound);
    const own = await ownProfessional(m, clinicId, actor.membershipId);
    if (!own || own.id !== r.profesional_id)
      throw new ForbiddenException(PERIO_ERRORS.notAuthor);
    return r;
  }

  private async authorDraft(
    m: EntityManager,
    clinicId: number,
    id: number,
    version: number,
    actor: ClinicalActor,
  ) {
    const r = await this.authorLocked(m, clinicId, id, actor);
    if (r.estado !== 'draft') throw new ConflictException(PERIO_ERRORS.locked);
    if (r.version !== version)
      throw new ConflictException(PERIO_ERRORS.version);
    return r;
  }

  private async detailOf(clinicId: number, id: number, actor: ClinicalActor) {
    const m = this.ds.manager;
    return this.detail(m, await this.find(m, clinicId, id), actor);
  }

  private async detail(
    m: EntityManager,
    r: Periodontograma,
    actor: ClinicalActor,
  ) {
    const where = { clinic_id: r.clinic_id, periodontograma_id: r.id };
    const piezas = await m
      .getRepository(PeriodontogramaPieza)
      .find({ where, order: { pieza: 'ASC' } });
    const sitios = await m.getRepository(PeriodontogramaSitio).find({ where });
    const own = await ownProfessional(m, r.clinic_id, actor.membershipId);
    const names = await this.professionalNames(m, r.clinic_id, [
      r.profesional_id,
    ]);
    const summaries = await this.summaries(m, r.clinic_id, [r.id]);
    return {
      ...this.header(r, names, own?.id),
      resumen: summaries.get(r.id) ?? summaryOf(),
      piezas: piezas.map((p) => ({
        pieza: p.pieza,
        estado: p.estado,
        movilidad: p.movilidad,
        furca_v: p.furca_v,
        furca_l: p.furca_l,
        furca_m: p.furca_m,
        furca_d: p.furca_d,
        nota: p.nota,
        sitios: sitios
          .filter((s) => s.pieza === p.pieza)
          .sort(
            (a, b) =>
              PERIO_SITIOS.indexOf(a.sitio) - PERIO_SITIOS.indexOf(b.sitio),
          )
          .map((s) => ({
            sitio: s.sitio,
            sondaje: s.sondaje,
            recesion: s.recesion,
            nic: attachmentLevel(p.estado, s.sondaje, s.recesion),
            sangrado: bool(s.sangrado),
            placa: bool(s.placa),
            supuracion: bool(s.supuracion),
          })),
      })),
    };
  }

  private header(
    r: Periodontograma,
    names: Map<number, string>,
    ownId?: number,
  ) {
    return {
      id: r.id,
      paciente_id: r.paciente_id,
      consulta_id: r.consulta_id,
      evaluado_at: r.evaluado_at.toISOString(),
      estado: r.estado,
      observaciones: r.observaciones,
      version: r.version,
      finalizado_at: r.finalizado_at?.toISOString() ?? null,
      anulado_at: r.anulado_at?.toISOString() ?? null,
      motivo_anulacion: r.motivo_anulacion,
      profesional: {
        id: r.profesional_id,
        nombre: names.get(r.profesional_id) ?? '',
      },
      es_autor: ownId !== undefined && ownId === r.profesional_id,
    };
  }

  private async professionalNames(
    m: EntityManager,
    clinicId: number,
    ids: number[],
  ): Promise<Map<number, string>> {
    const unique = [...new Set(ids)];
    if (!unique.length) return new Map();
    const profs = await m
      .getRepository(Profesional)
      .find({ where: { clinic_id: clinicId, id: In(unique) } });
    const people = profs.length
      ? await m.getRepository(ClinicPersona).find({
          where: {
            clinic_id: clinicId,
            id: In(profs.map((p) => p.persona_id)),
          },
        })
      : [];
    return new Map(
      profs.map((p) => {
        const person = people.find((x) => x.id === p.persona_id);
        return [p.id, person ? `${person.nombre} ${person.apellido}` : ''];
      }),
    );
  }

  private async summaries(m: EntityManager, clinicId: number, ids: number[]) {
    const out = new Map<number, ReturnType<typeof summaryOf>>();
    if (!ids.length) return out;
    const rows: SummaryRow[] = await m.query(
      `SELECT periodontograma_id AS id, COUNT(sondaje) AS sondaje, MAX(sondaje) AS sondaje_max,
              COUNT(sangrado) AS sangrado, SUM(sangrado) AS sangrado_si,
              COUNT(placa) AS placa, SUM(placa) AS placa_si,
              COUNT(supuracion) AS supuracion, SUM(supuracion) AS supuracion_si
         FROM periodontograma_sitios
        WHERE clinic_id = ? AND periodontograma_id IN (${ids.map(() => '?').join(',')})
        GROUP BY periodontograma_id`,
      [clinicId, ...ids],
    );
    for (const r of rows) out.set(Number(r.id), summaryOf(r));
    return out;
  }
}
