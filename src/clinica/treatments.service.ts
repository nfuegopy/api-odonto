import { ClinicProcedure } from './entities/clinic-procedure.entity';
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, IsNull } from 'typeorm';
import { SecurityEventsService } from '../identidad/security-events.service';
import { Paciente } from './entities/paciente.entity';
import { Profesional } from './entities/profesional.entity';
import { ClinicPersona } from './entities/clinic-persona.entity';
import { Consulta } from './entities/consulta.entity';
import { Turno } from './entities/turno.entity';
import { DentalFindingType } from './entities/dental-finding-type.entity';
import { OdontogramaRegistro } from './entities/odontograma-registro.entity';
import { ProcedureCatalog } from './entities/procedure-catalog.entity';
import { Diagnostico } from './entities/diagnostico.entity';
import {
  PlanTratamiento,
  type PlanStatus,
} from './entities/plan-tratamiento.entity';
import { PlanItem, type ItemStatus } from './entities/plan-item.entity';
import { PlanVersion, type PlanEvento } from './entities/plan-version.entity';
import {
  OdontogramService,
  isPermanent,
  isPrimary,
  ownProfessional,
} from './odontogram.service';
import type { ClinicalActor } from './clinical-records.service';
import type {
  AddPlanItemDto,
  CompleteItemDto,
  CreateDiagnosisDto,
  CreatePlanDto,
  UpdatePlanDto,
} from './dto/treatments.dto';
import { CLINICAL_ISOLATION } from './clinical-transaction';

export const TREAT_ERRORS = {
  patient: { code: 'PATIENT_NOT_FOUND', message: 'Paciente no encontrado.' },
  noLink: {
    code: 'RECORDS_NO_PROFESSIONAL_LINK',
    message:
      'Para registrar tratamientos tu cuenta debe estar vinculada a una ficha profesional activa.',
  },
  plan: {
    code: 'PLAN_NOT_FOUND',
    message: 'Plan de tratamiento no encontrado.',
  },
  item: {
    code: 'PLAN_ITEM_NOT_FOUND',
    message: 'Procedimiento del plan no encontrado.',
  },
  diagnosis: {
    code: 'DIAGNOSIS_NOT_FOUND',
    message: 'Diagnóstico no encontrado.',
  },
  notResponsible: {
    code: 'PLAN_NOT_RESPONSIBLE',
    message: 'Solo el profesional responsable del plan puede modificarlo.',
  },
  procedure: {
    code: 'PROCEDURE_INVALID',
    message: 'Procedimiento desconocido o inactivo.',
  },
  toothRequired: {
    code: 'PROCEDURE_TOOTH_REQUIRED',
    message: 'Este procedimiento requiere indicar la pieza.',
  },
  surfaceRequired: {
    code: 'PROCEDURE_SURFACE_REQUIRED',
    message: 'Este procedimiento requiere indicar la superficie.',
  },
  toothNotAllowed: {
    code: 'PROCEDURE_TOOTH_NOT_ALLOWED',
    message: 'Este procedimiento no se asocia a una pieza.',
  },
  tooth: {
    code: 'TOOTH_INVALID',
    message: 'Pieza dental inválida (numeración FDI).',
  },
  state: {
    code: 'PLAN_INVALID_STATE',
    message: 'El plan no admite esta operación en su estado actual.',
  },
  reasonRequired: {
    code: 'PLAN_CHANGE_REASON_REQUIRED',
    message: 'Un plan aceptado solo se modifica indicando el motivo.',
  },
  empty: { code: 'PLAN_EMPTY', message: 'El plan no tiene procedimientos.' },
  discount: {
    code: 'PLAN_DISCOUNT_INVALID',
    message: 'El descuento no puede superar el subtotal y requiere un motivo.',
  },
  itemState: {
    code: 'PLAN_ITEM_INVALID_STATE',
    message: 'El procedimiento no admite este cambio en su estado actual.',
  },
  appointment: {
    code: 'PLAN_ITEM_APPOINTMENT_INVALID',
    message: 'El turno no corresponde a este paciente.',
  },
  consultation: {
    code: 'CONSULTATION_INVALID',
    message: 'La consulta no corresponde a este paciente o no es tuya.',
  },
  registro: {
    code: 'FINDING_INVALID',
    message: 'El hallazgo no corresponde a este paciente o no está vigente.',
  },
  diagState: {
    code: 'DIAGNOSIS_INVALID_STATE',
    message: 'El diagnóstico no admite este cambio.',
  },
} as const;

const DECIDABLE: PlanStatus[] = ['proposed'];
const EDITABLE: PlanStatus[] = ['draft', 'proposed', 'accepted', 'in_progress'];
const big = (v: string | number | bigint) => BigInt(v);

/**
 * OD-006 V6 — Diagnósticos, planes de tratamiento, procedimientos y presupuesto clínico.
 *
 * - Todo filtra por la clínica del contexto; los planes se modifican solo por su
 *   profesional responsable; un procedimiento lo realiza la ficha propia del usuario.
 * - Plan aceptado o en curso: cualquier cambio exige motivo y genera una versión.
 * - Presupuesto en PYG (enteros): subtotal = suma de procedimientos no cancelados,
 *   total = subtotal − descuento (con motivo). No es facturación.
 * - Concurrencia: cada operación bloquea la fila del plan (y el odontograma al completar).
 */
@Injectable()
export class TreatmentsService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly events: SecurityEventsService,
    private readonly odontogram: OdontogramService,
  ) {}

  protected now(): Date {
    return new Date();
  }

  private async patient(
    m: EntityManager,
    clinicId: number,
    pacienteId: number,
  ) {
    const p = await m
      .getRepository(Paciente)
      .findOne({ where: { clinic_id: clinicId, id: pacienteId } });
    if (!p) throw new NotFoundException(TREAT_ERRORS.patient);
    return p;
  }

  private async own(m: EntityManager, clinicId: number, actor: ClinicalActor) {
    const o = await ownProfessional(m, clinicId, actor.membershipId);
    if (!o) throw new ForbiddenException(TREAT_ERRORS.noLink);
    return o;
  }

  private audit(
    m: EntityManager,
    actor: ClinicalActor,
    clinicId: number,
    event: Parameters<SecurityEventsService['record']>[1]['event_type'],
    details: Record<string, number | string>,
  ) {
    return this.events.record(m, {
      event_type: event,
      result: 'success',
      actor_user_id: actor.userId,
      clinic_id: clinicId,
      details,
    });
  }

  async catalog(clinicId: number) {
    // PlanItem requiere una referencia al catálogo global.
    const [globals, overrides] = await Promise.all([
      this.ds.getRepository(ProcedureCatalog).find({
        where: { active: true },
        order: { sort_order: 'ASC', name: 'ASC' },
      }),
      this.ds
        .getRepository(ClinicProcedure)
        .find({ where: { clinic_id: clinicId } }),
    ]);
    const byId = new Map(overrides.map((row) => [row.procedure_id, row]));
    const shared = globals.flatMap((p) => {
      const local = byId.get(p.id);
      if (local && !local.active) return [];
      return [
        {
          source: local ? 'override' : 'global',
          code: p.code,
          name: local?.name ?? p.name,
          requires: p.requires,
          default_price: Number(local?.default_price ?? p.default_price),
        },
      ];
    });
    return [
      ...shared,
      ...overrides
        .filter((p) => p.active && p.procedure_id === null)
        .map((p) => ({
          code: 'local:' + p.id,
          source: 'custom',
          name: p.name,
          requires: p.requires,
          default_price: Number(p.default_price),
        })),
    ];
  }

  // ------------------------------------------------------------------ diagnósticos
  async createDiagnosis(
    clinicId: number,
    pacienteId: number,
    dto: CreateDiagnosisDto,
    actor: ClinicalActor,
  ) {
    const id = await this.ds.transaction(CLINICAL_ISOLATION, async (m) => {
      await this.patient(m, clinicId, pacienteId);
      const own = await this.own(m, clinicId, actor);
      let pieza = dto.pieza ?? null;
      let superficie = dto.superficie ?? null;
      if (dto.odontograma_registro_id) {
        const r = await m.getRepository(OdontogramaRegistro).findOne({
          where: { clinic_id: clinicId, id: dto.odontograma_registro_id },
        });
        if (!r || r.paciente_id !== pacienteId || r.estado !== 'active')
          throw new UnprocessableEntityException(TREAT_ERRORS.registro);
        pieza = r.pieza;
        superficie = r.superficie;
      }
      if (pieza !== null && !isPermanent(pieza) && !isPrimary(pieza))
        throw new UnprocessableEntityException(TREAT_ERRORS.tooth);
      if (dto.consulta_id)
        await this.assertConsultation(
          m,
          clinicId,
          pacienteId,
          dto.consulta_id,
          own.id,
        );
      const r = await m.getRepository(Diagnostico).insert({
        clinic_id: clinicId,
        paciente_id: pacienteId,
        profesional_id: own.id,
        consulta_id: dto.consulta_id ?? null,
        odontograma_registro_id: dto.odontograma_registro_id ?? null,
        pieza,
        superficie: pieza === null ? null : superficie,
        descripcion: dto.descripcion,
        status: 'active',
        created_by: actor.userId,
      });
      const newId = Number((r.identifiers[0] as { id: number }).id);
      await this.audit(m, actor, clinicId, 'diagnosis.created', {
        paciente_id: pacienteId,
        diagnostico_id: newId,
      });
      return newId;
    });
    return id;
  }

  async setDiagnosisStatus(
    clinicId: number,
    diagnosticoId: number,
    status: 'resolved' | 'voided',
    motivo: string | null,
    actor: ClinicalActor,
  ) {
    await this.ds.transaction(CLINICAL_ISOLATION, async (m) => {
      const d = await m.getRepository(Diagnostico).findOne({
        where: { clinic_id: clinicId, id: diagnosticoId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!d) throw new NotFoundException(TREAT_ERRORS.diagnosis);
      const own = await this.own(m, clinicId, actor);
      if (own.id !== d.profesional_id)
        throw new ForbiddenException(TREAT_ERRORS.notResponsible);
      if (d.status !== 'active')
        throw new ConflictException(TREAT_ERRORS.diagState);
      if (status === 'voided' && !motivo)
        throw new UnprocessableEntityException(TREAT_ERRORS.diagState);
      await m
        .getRepository(Diagnostico)
        .update(
          { clinic_id: clinicId, id: diagnosticoId },
          { status, status_reason: motivo },
        );
      await this.audit(m, actor, clinicId, 'diagnosis.status_changed', {
        paciente_id: d.paciente_id,
        diagnostico_id: diagnosticoId,
        status,
      });
    });
  }

  private async assertConsultation(
    m: EntityManager,
    clinicId: number,
    pacienteId: number,
    consultaId: number,
    ownId: number,
  ) {
    const c = await m
      .getRepository(Consulta)
      .findOne({ where: { clinic_id: clinicId, id: consultaId } });
    if (
      !c ||
      c.paciente_id !== pacienteId ||
      c.profesional_id !== ownId ||
      c.status === 'voided'
    )
      throw new UnprocessableEntityException(TREAT_ERRORS.consultation);
  }

  // ------------------------------------------------------------------ planes
  async createPlan(
    clinicId: number,
    pacienteId: number,
    dto: CreatePlanDto,
    actor: ClinicalActor,
  ) {
    return this.ds.transaction(CLINICAL_ISOLATION, async (m) => {
      await this.patient(m, clinicId, pacienteId);
      const own = await this.own(m, clinicId, actor);
      const r = await m.getRepository(PlanTratamiento).insert({
        clinic_id: clinicId,
        paciente_id: pacienteId,
        profesional_id: own.id,
        titulo: dto.titulo,
        observaciones: dto.observaciones ?? null,
        status: 'draft',
        version: 1,
        moneda: 'PYG',
        subtotal: '0',
        descuento: '0',
        total: '0',
        created_by: actor.userId,
      });
      const id = Number((r.identifiers[0] as { id: number }).id);
      await this.audit(m, actor, clinicId, 'treatment.plan_created', {
        paciente_id: pacienteId,
        plan_id: id,
      });
      return id;
    });
  }

  /** Bloquea el plan y verifica que el usuario sea su profesional responsable. */
  private async lockPlan(
    m: EntityManager,
    clinicId: number,
    planId: number,
    actor: ClinicalActor,
    requireResponsible = true,
  ) {
    const plan = await m.getRepository(PlanTratamiento).findOne({
      where: { clinic_id: clinicId, id: planId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!plan) throw new NotFoundException(TREAT_ERRORS.plan);
    const own = await this.own(m, clinicId, actor);
    if (requireResponsible && own.id !== plan.profesional_id)
      throw new ForbiddenException(TREAT_ERRORS.notResponsible);
    return { plan, own };
  }

  /** Cambios sobre un plan aceptado o en curso exigen motivo y dejan versión 'modified'. */
  private changeRules(
    plan: PlanTratamiento,
    motivo: string | null | undefined,
  ) {
    if (!EDITABLE.includes(plan.status))
      throw new ConflictException(TREAT_ERRORS.state);
    const committed =
      plan.status === 'accepted' || plan.status === 'in_progress';
    if (committed && !motivo)
      throw new UnprocessableEntityException(TREAT_ERRORS.reasonRequired);
    return committed;
  }

  private async recalc(
    m: EntityManager,
    clinicId: number,
    planId: number,
    descuento?: bigint,
  ) {
    const items = await m
      .getRepository(PlanItem)
      .find({ where: { clinic_id: clinicId, plan_id: planId } });
    const subtotal = items
      .filter((i) => i.status !== 'cancelled')
      .reduce((s, i) => s + big(i.subtotal), 0n);
    const plan = await m
      .getRepository(PlanTratamiento)
      .findOne({ where: { clinic_id: clinicId, id: planId } });
    const desc = descuento ?? big(plan!.descuento);
    if (desc > subtotal)
      throw new UnprocessableEntityException(TREAT_ERRORS.discount);
    await m.getRepository(PlanTratamiento).update(
      { clinic_id: clinicId, id: planId },
      {
        subtotal: subtotal.toString(),
        descuento: desc.toString(),
        total: (subtotal - desc).toString(),
      },
    );
  }

  private async snapshot(
    m: EntityManager,
    clinicId: number,
    planId: number,
    evento: PlanEvento,
    motivo: string | null,
    actor: ClinicalActor,
  ) {
    const plan = (await m
      .getRepository(PlanTratamiento)
      .findOne({ where: { clinic_id: clinicId, id: planId } }))!;
    const items = await m.getRepository(PlanItem).find({
      where: { clinic_id: clinicId, plan_id: planId },
      order: { etapa: 'ASC', orden: 'ASC', id: 'ASC' },
    });
    const version =
      plan.version +
      (evento === 'proposed' &&
      plan.version === 1 &&
      !(await this.hasVersions(m, clinicId, planId))
        ? 0
        : 1);
    await m.getRepository(PlanVersion).insert({
      clinic_id: clinicId,
      plan_id: planId,
      version,
      evento,
      motivo,
      total: plan.total,
      created_by: actor.userId,
      snapshot: {
        titulo: plan.titulo,
        status: plan.status,
        moneda: plan.moneda,
        subtotal: Number(plan.subtotal),
        descuento: Number(plan.descuento),
        descuento_motivo: plan.descuento_motivo,
        total: Number(plan.total),
        items: items.map((i) => ({
          id: i.id,
          procedimiento: i.procedure_snapshot.code,
          detalle_procedimiento: i.procedure_snapshot,
          clinic_procedure_id: i.clinic_procedure_id,
          notas: i.notas,
          fecha_prevista: i.fecha_prevista,
          pieza: i.pieza,
          superficie: i.superficie,
          etapa: i.etapa,
          orden: i.orden,
          cantidad: i.cantidad,
          precio_unitario: Number(i.precio_unitario),
          subtotal: Number(i.subtotal),
          status: i.status,
        })),
      },
    });
    await m
      .getRepository(PlanTratamiento)
      .update(
        { clinic_id: clinicId, id: planId },
        { version, updated_by: actor.userId },
      );
  }

  private async hasVersions(
    m: EntityManager,
    clinicId: number,
    planId: number,
  ) {
    return (
      (await m
        .getRepository(PlanVersion)
        .count({ where: { clinic_id: clinicId, plan_id: planId } })) > 0
    );
  }

  async updatePlan(
    clinicId: number,
    planId: number,
    dto: UpdatePlanDto,
    actor: ClinicalActor,
  ) {
    await this.ds.transaction(CLINICAL_ISOLATION, async (m) => {
      const { plan } = await this.lockPlan(m, clinicId, planId, actor);
      const committed = this.changeRules(plan, dto.motivo);
      const changes: Partial<PlanTratamiento> = { updated_by: actor.userId };
      if (dto.titulo !== undefined) changes.titulo = dto.titulo;
      if (dto.observaciones !== undefined)
        changes.observaciones = dto.observaciones;
      let descuento: bigint | undefined;
      if (dto.descuento !== undefined) {
        descuento = big(dto.descuento);
        if (descuento > 0n && !dto.descuento_motivo)
          throw new UnprocessableEntityException(TREAT_ERRORS.discount);
        changes.descuento_motivo =
          descuento > 0n ? dto.descuento_motivo! : null;
      }
      if (plan.status === 'proposed') changes.status = 'draft'; // un cambio invalida la propuesta
      await m
        .getRepository(PlanTratamiento)
        .update({ clinic_id: clinicId, id: planId }, changes);
      await this.recalc(m, clinicId, planId, descuento);
      if (committed)
        await this.snapshot(
          m,
          clinicId,
          planId,
          'modified',
          dto.motivo ?? null,
          actor,
        );
      await this.audit(m, actor, clinicId, 'treatment.plan_changed', {
        paciente_id: plan.paciente_id,
        plan_id: planId,
      });
    });
  }

  async addItem(
    clinicId: number,
    planId: number,
    dto: AddPlanItemDto,
    actor: ClinicalActor,
  ) {
    await this.ds.transaction(CLINICAL_ISOLATION, async (m) => {
      const { plan } = await this.lockPlan(m, clinicId, planId, actor);
      const committed = this.changeRules(plan, dto.motivo);
      const custom = dto.procedure_code.startsWith('local:');
      const proc = custom
        ? await m.getRepository(ClinicProcedure).findOne({
            where: {
              clinic_id: clinicId,
              id: Number(dto.procedure_code.slice(6)),
              procedure_id: IsNull(),
              active: true,
            },
            lock: { mode: 'pessimistic_write' },
          })
        : await m.getRepository(ProcedureCatalog).findOne({
            where: { code: dto.procedure_code, active: true },
            lock: { mode: 'pessimistic_write' },
          });
      if (!proc) throw new UnprocessableEntityException(TREAT_ERRORS.procedure);
      const local = custom
        ? null
        : await m.getRepository(ClinicProcedure).findOne({
            where: { clinic_id: clinicId, procedure_id: proc.id },
            lock: { mode: 'pessimistic_write' },
          });
      if (local && !local.active)
        throw new UnprocessableEntityException(TREAT_ERRORS.procedure);
      const pieza = dto.pieza ?? null;
      const sup = dto.superficie ?? null;
      if (proc.requires === 'none' && pieza !== null)
        throw new UnprocessableEntityException(TREAT_ERRORS.toothNotAllowed);
      if (proc.requires !== 'none' && pieza === null)
        throw new UnprocessableEntityException(TREAT_ERRORS.toothRequired);
      if (proc.requires === 'surface' && !sup)
        throw new UnprocessableEntityException(TREAT_ERRORS.surfaceRequired);
      if (pieza !== null && !isPermanent(pieza) && !isPrimary(pieza))
        throw new UnprocessableEntityException(TREAT_ERRORS.tooth);
      if (dto.diagnostico_id) {
        const d = await m.getRepository(Diagnostico).findOne({
          where: { clinic_id: clinicId, id: dto.diagnostico_id },
          lock: { mode: 'pessimistic_write' },
        });
        if (!d || d.paciente_id !== plan.paciente_id || d.status !== 'active')
          throw new UnprocessableEntityException(TREAT_ERRORS.diagnosis);
      }
      const precio = big(
        dto.precio_unitario ?? local?.default_price ?? proc.default_price,
      );
      const cantidad = dto.cantidad ?? 1;
      await m.getRepository(PlanItem).insert({
        clinic_id: clinicId,
        plan_id: planId,
        procedure_id: custom ? null : proc.id,
        clinic_procedure_id: custom ? proc.id : null,
        procedure_snapshot: {
          source: custom ? 'custom' : local ? 'override' : 'global',
          code: proc.code,
          name: local?.name ?? proc.name,
          requires: proc.requires,
          result_finding_type_id: proc.result_finding_type_id,
        },
        diagnostico_id: dto.diagnostico_id ?? null,
        etapa: dto.etapa ?? 1,
        orden: dto.orden ?? 1,
        pieza,
        superficie: proc.requires === 'none' ? null : sup,
        precio_unitario: precio.toString(),
        cantidad,
        subtotal: (precio * BigInt(cantidad)).toString(),
        status: 'pending',
        fecha_prevista: dto.fecha_prevista ?? null,
        notas: dto.notas ?? null,
        created_by: actor.userId,
      });
      if (plan.status === 'proposed')
        await m
          .getRepository(PlanTratamiento)
          .update({ clinic_id: clinicId, id: planId }, { status: 'draft' });
      await this.recalc(m, clinicId, planId);
      if (committed)
        await this.snapshot(
          m,
          clinicId,
          planId,
          'modified',
          dto.motivo ?? null,
          actor,
        );
      await this.audit(m, actor, clinicId, 'treatment.plan_changed', {
        paciente_id: plan.paciente_id,
        plan_id: planId,
      });
    });
  }

  async changePrice(
    clinicId: number,
    itemId: number,
    price: number,
    actor: ClinicalActor,
  ) {
    await this.ds.transaction(CLINICAL_ISOLATION, async (m) => {
      const repo = m.getRepository(PlanItem);
      const where = { clinic_id: clinicId, id: itemId };
      const current = await repo.findOne({ where });
      if (!current) throw new NotFoundException(TREAT_ERRORS.item);
      const { plan } = await this.lockPlan(m, clinicId, current.plan_id, actor);
      if (plan.status !== 'draft')
        throw new ConflictException(TREAT_ERRORS.state);
      const item = await repo.findOne({
        where,
        lock: { mode: 'pessimistic_write' },
      });
      if (!item || !['pending', 'scheduled'].includes(item.status))
        throw new ConflictException(TREAT_ERRORS.itemState);
      await repo.update(where, {
        precio_unitario: String(price),
        subtotal: (BigInt(price) * BigInt(item.cantidad)).toString(),
        updated_by: actor.userId,
      });
      await this.recalc(m, clinicId, plan.id);
      await this.audit(m, actor, clinicId, 'treatment.plan_changed', {
        paciente_id: plan.paciente_id,
        plan_id: plan.id,
      });
    });
  }

  async cancelItem(
    clinicId: number,
    itemId: number,
    motivo: string,
    actor: ClinicalActor,
  ) {
    await this.ds.transaction(CLINICAL_ISOLATION, async (m) => {
      const item0 = await m
        .getRepository(PlanItem)
        .findOne({ where: { clinic_id: clinicId, id: itemId } });
      if (!item0) throw new NotFoundException(TREAT_ERRORS.item);
      const { plan } = await this.lockPlan(m, clinicId, item0.plan_id, actor);
      const committed = this.changeRules(plan, motivo);
      const item = (await m
        .getRepository(PlanItem)
        .findOne({ where: { clinic_id: clinicId, id: itemId } }))!;
      if (item.status === 'done' || item.status === 'cancelled')
        throw new ConflictException(TREAT_ERRORS.itemState);
      await m.getRepository(PlanItem).update(
        { clinic_id: clinicId, id: itemId },
        {
          status: 'cancelled',
          cancel_reason: motivo,
          updated_by: actor.userId,
        },
      );
      if (plan.status === 'proposed')
        await m
          .getRepository(PlanTratamiento)
          .update({ clinic_id: clinicId, id: plan.id }, { status: 'draft' });
      await this.recalc(m, clinicId, plan.id);
      if (committed) {
        await this.snapshot(m, clinicId, plan.id, 'modified', motivo, actor);
        await this.maybeComplete(m, clinicId, plan.id, actor);
      }
      await this.audit(m, actor, clinicId, 'treatment.plan_changed', {
        paciente_id: plan.paciente_id,
        plan_id: plan.id,
      });
    });
  }

  async propose(clinicId: number, planId: number, actor: ClinicalActor) {
    await this.ds.transaction(CLINICAL_ISOLATION, async (m) => {
      const { plan } = await this.lockPlan(m, clinicId, planId, actor);
      if (plan.status !== 'draft')
        throw new ConflictException(TREAT_ERRORS.state);
      const items = await m.getRepository(PlanItem).count({
        where: {
          clinic_id: clinicId,
          plan_id: planId,
          status: In(['pending', 'scheduled', 'in_progress']),
        },
      });
      if (!items) throw new UnprocessableEntityException(TREAT_ERRORS.empty);
      await m
        .getRepository(PlanTratamiento)
        .update({ clinic_id: clinicId, id: planId }, { status: 'proposed' });
      await this.snapshot(m, clinicId, planId, 'proposed', null, actor);
      await this.audit(m, actor, clinicId, 'treatment.plan_changed', {
        paciente_id: plan.paciente_id,
        plan_id: planId,
      });
    });
  }

  /** Aceptación o rechazo del paciente (lo registra el profesional responsable). */
  async decide(
    clinicId: number,
    planId: number,
    decision: 'accepted' | 'rejected',
    nota: string | null,
    actor: ClinicalActor,
  ) {
    await this.ds.transaction(CLINICAL_ISOLATION, async (m) => {
      const { plan } = await this.lockPlan(m, clinicId, planId, actor);
      if (!DECIDABLE.includes(plan.status))
        throw new ConflictException(TREAT_ERRORS.state);
      await m
        .getRepository(PlanTratamiento)
        .update(
          { clinic_id: clinicId, id: planId },
          { status: decision, decision_at: this.now(), decision_nota: nota },
        );
      await this.snapshot(m, clinicId, planId, decision, nota, actor);
      await this.audit(m, actor, clinicId, 'treatment.plan_decided', {
        paciente_id: plan.paciente_id,
        plan_id: planId,
        decision,
      });
    });
  }

  async cancelPlan(
    clinicId: number,
    planId: number,
    motivo: string,
    actor: ClinicalActor,
  ) {
    await this.ds.transaction(CLINICAL_ISOLATION, async (m) => {
      const { plan } = await this.lockPlan(m, clinicId, planId, actor);
      if (['completed', 'cancelled', 'rejected'].includes(plan.status))
        throw new ConflictException(TREAT_ERRORS.state);
      await m.getRepository(PlanItem).update(
        {
          clinic_id: clinicId,
          plan_id: planId,
          status: In(['pending', 'scheduled', 'in_progress']),
        },
        {
          status: 'cancelled',
          cancel_reason: `Plan cancelado: ${motivo}`.slice(0, 300),
          updated_by: actor.userId,
        },
      );
      await m
        .getRepository(PlanTratamiento)
        .update({ clinic_id: clinicId, id: planId }, { status: 'cancelled' });
      await this.recalc(m, clinicId, planId);
      await this.snapshot(m, clinicId, planId, 'cancelled', motivo, actor);
      await this.audit(m, actor, clinicId, 'treatment.plan_changed', {
        paciente_id: plan.paciente_id,
        plan_id: planId,
      });
    });
  }

  // ------------------------------------------------------------------ seguimiento
  /** Programar (con turno opcional) o iniciar un procedimiento de un plan aceptado. */
  async setItemStatus(
    clinicId: number,
    itemId: number,
    status: Extract<ItemStatus, 'scheduled' | 'in_progress'>,
    turnoId: number | null,
    actor: ClinicalActor,
  ) {
    await this.ds.transaction(CLINICAL_ISOLATION, async (m) => {
      const item0 = await m
        .getRepository(PlanItem)
        .findOne({ where: { clinic_id: clinicId, id: itemId } });
      if (!item0) throw new NotFoundException(TREAT_ERRORS.item);
      const { plan } = await this.lockPlan(
        m,
        clinicId,
        item0.plan_id,
        actor,
        false,
      );
      if (plan.status !== 'accepted' && plan.status !== 'in_progress')
        throw new ConflictException(TREAT_ERRORS.state);
      const item = (await m
        .getRepository(PlanItem)
        .findOne({ where: { clinic_id: clinicId, id: itemId } }))!;
      if (!['pending', 'scheduled', 'in_progress'].includes(item.status))
        throw new ConflictException(TREAT_ERRORS.itemState);
      if (turnoId) {
        const t = await m
          .getRepository(Turno)
          .findOne({ where: { clinic_id: clinicId, id: turnoId } });
        if (
          !t ||
          t.paciente_id !== plan.paciente_id ||
          t.status === 'cancelled'
        )
          throw new UnprocessableEntityException(TREAT_ERRORS.appointment);
      }
      await m.getRepository(PlanItem).update(
        { clinic_id: clinicId, id: itemId },
        {
          status,
          turno_id: turnoId ?? item.turno_id,
          updated_by: actor.userId,
        },
      );
      if (plan.status === 'accepted')
        await m
          .getRepository(PlanTratamiento)
          .update(
            { clinic_id: clinicId, id: plan.id },
            { status: 'in_progress' },
          );
      await this.audit(m, actor, clinicId, 'treatment.plan_changed', {
        paciente_id: plan.paciente_id,
        plan_id: plan.id,
      });
    });
  }

  /**
   * Realizado: lo registra la ficha propia del usuario. Si el procedimiento deja un
   * hallazgo (p. ej. restauración) y tiene pieza, se agrega al odontograma; el hallazgo
   * del diagnóstico vinculado queda `superseded` (no se borra). El diagnóstico se resuelve.
   */
  async completeItem(
    clinicId: number,
    itemId: number,
    dto: CompleteItemDto,
    actor: ClinicalActor,
  ) {
    await this.ds.transaction(CLINICAL_ISOLATION, async (m) => {
      const item0 = await m
        .getRepository(PlanItem)
        .findOne({ where: { clinic_id: clinicId, id: itemId } });
      if (!item0) throw new NotFoundException(TREAT_ERRORS.item);
      const { plan, own } = await this.lockPlan(
        m,
        clinicId,
        item0.plan_id,
        actor,
        false,
      );
      if (plan.status !== 'accepted' && plan.status !== 'in_progress')
        throw new ConflictException(TREAT_ERRORS.state);
      const item = (await m
        .getRepository(PlanItem)
        .findOne({ where: { clinic_id: clinicId, id: itemId } }))!;
      if (!['pending', 'scheduled', 'in_progress'].includes(item.status))
        throw new ConflictException(TREAT_ERRORS.itemState);
      if (dto.consulta_id)
        await this.assertConsultation(
          m,
          clinicId,
          plan.paciente_id,
          dto.consulta_id,
          own.id,
        );

      let registroId: number | null = null;
      const proc = item.procedure_snapshot;
      const diag = item.diagnostico_id
        ? await m.getRepository(Diagnostico).findOne({
            where: { clinic_id: clinicId, id: item.diagnostico_id },
            lock: { mode: 'pessimistic_write' },
          })
        : null;
      if (proc.result_finding_type_id && item.pieza !== null) {
        const ft = (await m
          .getRepository(DentalFindingType)
          .findOne({ where: { id: proc.result_finding_type_id } }))!;
        const supersede: number[] = [];
        if (diag?.odontograma_registro_id) {
          const r = await m.getRepository(OdontogramaRegistro).findOne({
            where: { clinic_id: clinicId, id: diag.odontograma_registro_id },
          });
          if (r?.estado === 'active') supersede.push(r.id);
        }
        // Prótesis (implante, corona sobre pieza perdida): reemplaza la ausencia vigente
        // de esa pieza; el registro de ausencia queda en el historial como superseded.
        if (ft.category === 'prosthesis') {
          const ausencias = await m
            .getRepository(OdontogramaRegistro)
            .createQueryBuilder('r')
            .innerJoin(DentalFindingType, 't', 't.id = r.finding_type_id')
            .where('r.clinic_id = :c AND r.paciente_id = :p AND r.pieza = :z', {
              c: clinicId,
              p: plan.paciente_id,
              z: item.pieza,
            })
            .andWhere("r.estado = 'active' AND t.is_absence = 1")
            .getMany();
          for (const a of ausencias)
            if (!supersede.includes(a.id)) supersede.push(a.id);
        }
        registroId = await this.odontogram.addFindingIn(
          m,
          clinicId,
          plan.paciente_id,
          {
            pieza: item.pieza,
            superficie:
              ft.applies_to === 'tooth' ? null : (item.superficie as never),
            finding_code: ft.code,
            nota: `Procedimiento: ${proc.name}`.slice(0, 500),
            consulta_id: dto.consulta_id ?? null,
          },
          actor,
          supersede,
        );
      }
      await m.getRepository(PlanItem).update(
        { clinic_id: clinicId, id: itemId },
        {
          status: 'done',
          realizado_at: this.now(),
          profesional_id: own.id,
          consulta_id: dto.consulta_id ?? item.consulta_id,
          notas: dto.notas ?? item.notas,
          odontograma_registro_id: registroId,
          updated_by: actor.userId,
        },
      );
      if (diag && diag.status === 'active')
        await m.getRepository(Diagnostico).update(
          { clinic_id: clinicId, id: diag.id, status: 'active' },
          {
            status: 'resolved',
            status_reason: `Tratado (procedimiento ${itemId})`,
          },
        );
      if (plan.status === 'accepted')
        await m
          .getRepository(PlanTratamiento)
          .update(
            { clinic_id: clinicId, id: plan.id },
            { status: 'in_progress' },
          );
      await this.audit(m, actor, clinicId, 'treatment.item_completed', {
        paciente_id: plan.paciente_id,
        plan_id: plan.id,
        item_id: itemId,
      });
      await this.maybeComplete(m, clinicId, plan.id, actor);
    });
  }

  private async maybeComplete(
    m: EntityManager,
    clinicId: number,
    planId: number,
    actor: ClinicalActor,
  ) {
    const items = await m
      .getRepository(PlanItem)
      .find({ where: { clinic_id: clinicId, plan_id: planId } });
    const vivos = items.filter((i) => i.status !== 'cancelled');
    if (vivos.length && vivos.every((i) => i.status === 'done')) {
      await m
        .getRepository(PlanTratamiento)
        .update({ clinic_id: clinicId, id: planId }, { status: 'completed' });
      await this.snapshot(m, clinicId, planId, 'completed', null, actor);
    }
  }

  // ------------------------------------------------------------------ lectura
  async overview(clinicId: number, pacienteId: number, actor: ClinicalActor) {
    const m = this.ds.manager;
    await this.patient(m, clinicId, pacienteId);
    const own = await ownProfessional(m, clinicId, actor.membershipId);
    const diags = await m.getRepository(Diagnostico).find({
      where: { clinic_id: clinicId, paciente_id: pacienteId },
      order: { created_at: 'DESC', id: 'DESC' },
    });
    const planes = await m.getRepository(PlanTratamiento).find({
      where: { clinic_id: clinicId, paciente_id: pacienteId },
      order: { created_at: 'DESC', id: 'DESC' },
    });
    const items = planes.length
      ? await m.getRepository(PlanItem).find({
          where: {
            clinic_id: clinicId,
            plan_id: In(planes.map((p) => p.id)),
          },
          order: { etapa: 'ASC', orden: 'ASC', id: 'ASC' },
        })
      : [];
    const versiones = planes.length
      ? await m.getRepository(PlanVersion).find({
          where: {
            clinic_id: clinicId,
            plan_id: In(planes.map((p) => p.id)),
          },
          order: { version: 'DESC' },
        })
      : [];
    const profIds = [
      ...new Set([
        ...diags.map((d) => d.profesional_id),
        ...planes.map((p) => p.profesional_id),
        ...items.map((i) => i.profesional_id).filter((x): x is number => !!x),
      ]),
    ];
    const profs = profIds.length
      ? await m
          .getRepository(Profesional)
          .find({ where: { clinic_id: clinicId, id: In(profIds) } })
      : [];
    const pers = profs.length
      ? await m.getRepository(ClinicPersona).find({
          where: {
            clinic_id: clinicId,
            id: In(profs.map((p) => p.persona_id)),
          },
        })
      : [];
    const profName = (id: number | null) => {
      if (!id) return null;
      const pe = pers.find(
        (x) => x.id === profs.find((p) => p.id === id)?.persona_id,
      );
      return pe ? `${pe.nombre} ${pe.apellido}` : '';
    };
    await this.audit(m, actor, clinicId, 'treatment.viewed', {
      paciente_id: pacienteId,
    });
    return {
      diagnosticos: diags.map((d) => ({
        id: d.id,
        descripcion: d.descripcion,
        pieza: d.pieza,
        superficie: d.superficie,
        status: d.status,
        status_reason: d.status_reason,
        odontograma_registro_id: d.odontograma_registro_id,
        consulta_id: d.consulta_id,
        created_at: d.created_at.toISOString(),
        profesional: {
          id: d.profesional_id,
          nombre: profName(d.profesional_id),
        },
        es_autor: !!own && own.id === d.profesional_id,
      })),
      planes: planes.map((p) => {
        const its = items.filter((i) => i.plan_id === p.id);
        const vivos = its.filter((i) => i.status !== 'cancelled');
        return {
          id: p.id,
          titulo: p.titulo,
          observaciones: p.observaciones,
          status: p.status,
          version: p.version,
          moneda: p.moneda,
          subtotal: Number(p.subtotal),
          descuento: Number(p.descuento),
          descuento_motivo: p.descuento_motivo,
          total: Number(p.total),
          decision_at: p.decision_at?.toISOString() ?? null,
          decision_nota: p.decision_nota,
          created_at: p.created_at.toISOString(),
          profesional: {
            id: p.profesional_id,
            nombre: profName(p.profesional_id),
          },
          es_responsable: !!own && own.id === p.profesional_id,
          progreso: {
            realizados: vivos.filter((i) => i.status === 'done').length,
            total: vivos.length,
          },
          items: its.map((i) => {
            const pr = i.procedure_snapshot;
            return {
              id: i.id,
              procedimiento: {
                code: pr.code,
                name: pr.name,
                source: pr.source,
                requires: pr.requires,
              },
              diagnostico_id: i.diagnostico_id,
              etapa: i.etapa,
              orden: i.orden,
              pieza: i.pieza,
              superficie: i.superficie,
              precio_unitario: Number(i.precio_unitario),
              cantidad: i.cantidad,
              subtotal: Number(i.subtotal),
              status: i.status,
              fecha_prevista: i.fecha_prevista,
              turno_id: i.turno_id,
              consulta_id: i.consulta_id,
              realizado_at: i.realizado_at?.toISOString() ?? null,
              realizado_por: profName(i.profesional_id),
              odontograma_registro_id: i.odontograma_registro_id,
              notas: i.notas,
              cancel_reason: i.cancel_reason,
            };
          }),
          versiones: versiones
            .filter((v) => v.plan_id === p.id)
            .map((v) => ({
              version: v.version,
              evento: v.evento,
              motivo: v.motivo,
              total: Number(v.total),
              created_at: v.created_at.toISOString(),
            })),
        };
      }),
      profesional_propio: own ? { id: own.id } : null,
    };
  }
}
