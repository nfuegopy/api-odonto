import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, type EntityManager, IsNull, Repository } from 'typeorm';
import {
  SecurityEventsService,
  type SecurityEventType,
} from '../identidad/security-events.service';
import { DentalFindingType } from './entities/dental-finding-type.entity';
import { ProcedureCatalog } from './entities/procedure-catalog.entity';
import { ClinicProcedure } from './entities/clinic-procedure.entity';
import type {
  CreateClinicProcedureDto,
  UpdateClinicProcedureDto,
  UpsertGlobalProcedureOverrideDto,
} from './dto/clinic-procedures.dto';

export interface EffectiveProcedureView {
  /** 'global' (sin personalizar), 'override' (global personalizado por esta clínica), 'custom' (propio). */
  source: 'global' | 'override' | 'custom';
  /** ID de `clinic_procedures` cuando source !== 'global'; null si no fue personalizado aún. */
  clinic_procedure_id: number | null;
  /** ID de `procedure_catalog` cuando source !== 'custom'; null si es exclusivo de la clínica. */
  procedure_id: number | null;
  code: string;
  name: string;
  global_name: string | null;
  requires: 'none' | 'tooth' | 'surface';
  default_price: number;
  global_default_price: number | null;
  result_finding_type_id: number | null;
  result_finding_type_name: string | null;
  active: boolean;
  sort_order: number;
}

/**
 * Catálogo efectivo de procedimientos por clínica (migración 18).
 * - Todas las operaciones se filtran por `clinicId` del contexto validado (`ClinicContextGuard`).
 * - Los precios/nombres globales nunca se modifican; los overrides viven en `clinic_procedures`.
 * - Los hallazgos (`dental_finding_types`) siguen siendo globales para consistencia del odontograma.
 * - No hay borrado físico: solo activación/desactivación.
 */
@Injectable()
export class ClinicProceduresService {
  constructor(
    @InjectDataSource()
    private readonly ds: DataSource,
    @InjectRepository(ProcedureCatalog)
    private readonly globalProcedures: Repository<ProcedureCatalog>,
    @InjectRepository(ClinicProcedure)
    private readonly clinicProcedures: Repository<ClinicProcedure>,
    @InjectRepository(DentalFindingType)
    private readonly findings: Repository<DentalFindingType>,
    private readonly events: SecurityEventsService,
  ) {}

  private async audit(
    m: EntityManager,
    clinicId: number,
    actorUserId: number,
    eventType: SecurityEventType,
    details: Record<string, string | number | boolean | string[]>,
  ) {
    await this.events.record(m, {
      event_type: eventType,
      result: 'success',
      actor_user_id: actorUserId,
      clinic_id: clinicId,
      details,
    });
  }

  private async findingNamesMap(): Promise<Map<number, string>> {
    const rows = await this.findings.find({ select: { id: true, name: true } });
    return new Map(rows.map((f) => [Number(f.id), f.name]));
  }

  async listEffective(clinicId: number): Promise<EffectiveProcedureView[]> {
    const [globals, locals, findingNames] = await Promise.all([
      this.globalProcedures.find({
        where: { active: true },
        order: { sort_order: 'ASC', id: 'ASC' },
      }),
      this.clinicProcedures.find({
        where: { clinic_id: clinicId },
        order: { sort_order: 'ASC', id: 'ASC' },
      }),
      this.findingNamesMap(),
    ]);

    const overridesByGlobalId = new Map<number, ClinicProcedure>();
    const customs: ClinicProcedure[] = [];
    for (const row of locals) {
      if (row.procedure_id !== null && row.procedure_id !== undefined) {
        overridesByGlobalId.set(Number(row.procedure_id), row);
      } else {
        customs.push(row);
      }
    }

    const effective: EffectiveProcedureView[] = [];
    for (const g of globals) {
      const ov = overridesByGlobalId.get(Number(g.id));
      const rfId = g.result_finding_type_id
        ? Number(g.result_finding_type_id)
        : null;
      if (ov) {
        effective.push({
          source: 'override',
          clinic_procedure_id: Number(ov.id),
          procedure_id: Number(g.id),
          code: g.code,
          name: ov.name,
          global_name: g.name,
          requires: g.requires,
          default_price: Number(ov.default_price),
          global_default_price: Number(g.default_price),
          result_finding_type_id: rfId,
          result_finding_type_name: rfId
            ? (findingNames.get(rfId) ?? null)
            : null,
          active: Boolean(ov.active),
          sort_order: Number(ov.sort_order),
        });
      } else {
        effective.push({
          source: 'global',
          clinic_procedure_id: null,
          procedure_id: Number(g.id),
          code: g.code,
          name: g.name,
          global_name: g.name,
          requires: g.requires,
          default_price: Number(g.default_price),
          global_default_price: Number(g.default_price),
          result_finding_type_id: rfId,
          result_finding_type_name: rfId
            ? (findingNames.get(rfId) ?? null)
            : null,
          active: Boolean(g.active),
          sort_order: Number(g.sort_order),
        });
      }
    }

    for (const c of customs) {
      const rfId = c.result_finding_type_id
        ? Number(c.result_finding_type_id)
        : null;
      effective.push({
        source: 'custom',
        clinic_procedure_id: Number(c.id),
        procedure_id: null,
        code: c.code,
        name: c.name,
        global_name: null,
        requires: c.requires,
        default_price: Number(c.default_price),
        global_default_price: null,
        result_finding_type_id: rfId,
        result_finding_type_name: rfId
          ? (findingNames.get(rfId) ?? null)
          : null,
        active: Boolean(c.active),
        sort_order: Number(c.sort_order),
      });
    }

    return effective.sort(
      (a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name),
    );
  }

  async listFindingsForClinic() {
    const rows = await this.findings.find({
      where: { active: true },
      order: { sort_order: 'ASC', id: 'ASC' },
    });
    return rows.map((f) => ({
      id: Number(f.id),
      code: f.code,
      name: f.name,
      applies_to: f.applies_to,
      category: f.category,
      color: f.color,
    }));
  }

  async upsertGlobalOverride(
    clinicId: number,
    procedureId: number,
    dto: UpsertGlobalProcedureOverrideDto,
    actorUserId: number,
  ): Promise<EffectiveProcedureView> {
    return this.ds.transaction(async (m) => {
      const globalRepo = m.getRepository(ProcedureCatalog);
      const clinicRepo = m.getRepository(ClinicProcedure);
      const globalProc = await globalRepo.findOne({
        where: { id: procedureId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!globalProc) {
        throw new NotFoundException({
          code: 'PROCEDURE_NOT_FOUND',
          message: 'Procedimiento global no encontrado.',
        });
      }

      let row = await clinicRepo.findOne({
        where: { clinic_id: clinicId, procedure_id: procedureId },
        lock: { mode: 'pessimistic_write' },
      });
      if (row) {
        row.default_price = String(dto.default_price);
        if (dto.name !== undefined) row.name = dto.name.trim();
        if (dto.active !== undefined) row.active = dto.active;
        if (dto.sort_order !== undefined) row.sort_order = dto.sort_order;
        row.updated_by = actorUserId;
        row = await clinicRepo.save(row);
      } else {
        row = await clinicRepo.save(
          clinicRepo.create({
            clinic_id: clinicId,
            procedure_id: Number(globalProc.id),
            code: globalProc.code,
            name: (dto.name ?? globalProc.name).trim(),
            requires: globalProc.requires,
            default_price: String(dto.default_price),
            result_finding_type_id: globalProc.result_finding_type_id,
            active: dto.active ?? true,
            sort_order: dto.sort_order ?? Number(globalProc.sort_order),
            created_by: actorUserId,
            updated_by: actorUserId,
          }),
        );
      }

      await this.audit(
        m,
        clinicId,
        actorUserId,
        'clinic_catalog.override_saved',
        {
          clinic_procedure_id: Number(row.id),
          procedure_id: Number(globalProc.id),
          code: globalProc.code,
          active: Boolean(row.active),
        },
      );

      const rfId = globalProc.result_finding_type_id
        ? Number(globalProc.result_finding_type_id)
        : null;
      const rf = rfId
        ? await m
            .getRepository(DentalFindingType)
            .findOne({ where: { id: rfId } })
        : null;

      return {
        source: 'override',
        clinic_procedure_id: Number(row.id),
        procedure_id: Number(globalProc.id),
        code: globalProc.code,
        name: row.name,
        global_name: globalProc.name,
        requires: globalProc.requires,
        default_price: Number(row.default_price),
        global_default_price: Number(globalProc.default_price),
        result_finding_type_id: rfId,
        result_finding_type_name: rf?.name ?? null,
        active: Boolean(row.active),
        sort_order: Number(row.sort_order),
      };
    });
  }

  private async resolveFinding(
    m: EntityManager,
    id: number | null | undefined,
  ): Promise<DentalFindingType | null> {
    if (id === null || id === undefined) return null;
    const f = await m.getRepository(DentalFindingType).findOne({
      where: { id },
    });
    if (!f) {
      throw new UnprocessableEntityException({
        code: 'RESULT_FINDING_INVALID',
        message: 'El hallazgo resultante indicado no existe.',
      });
    }
    return f;
  }

  async createCustom(
    clinicId: number,
    dto: CreateClinicProcedureDto,
    actorUserId: number,
  ): Promise<EffectiveProcedureView> {
    return this.ds.transaction(async (m) => {
      const clinicRepo = m.getRepository(ClinicProcedure);
      const code = dto.code.trim().toLowerCase();

      const dupLocal = await clinicRepo.findOne({
        where: { clinic_id: clinicId, code },
      });
      if (dupLocal) {
        throw new ConflictException({
          code: 'CLINIC_PROCEDURE_CODE_DUPLICATE',
          message: 'Ya existe un procedimiento con ese código en esta clínica.',
        });
      }

      const dupGlobal = await m
        .getRepository(ProcedureCatalog)
        .findOne({ where: { code } });
      if (dupGlobal) {
        throw new ConflictException({
          code: 'CLINIC_PROCEDURE_CODE_CONFLICTS_GLOBAL',
          message:
            'Ese código ya pertenece al catálogo global. Podés personalizar su precio en lugar de duplicarlo.',
        });
      }

      const rf = await this.resolveFinding(m, dto.result_finding_type_id);
      const saved = await clinicRepo.save(
        clinicRepo.create({
          clinic_id: clinicId,
          procedure_id: null,
          code,
          name: dto.name.trim(),
          requires: dto.requires,
          default_price: String(dto.default_price),
          result_finding_type_id: rf ? Number(rf.id) : null,
          active: true,
          sort_order: dto.sort_order ?? 100,
          created_by: actorUserId,
          updated_by: actorUserId,
        }),
      );

      await this.audit(
        m,
        clinicId,
        actorUserId,
        'clinic_catalog.procedure_created',
        {
          clinic_procedure_id: Number(saved.id),
          code: saved.code,
        },
      );

      return {
        source: 'custom',
        clinic_procedure_id: Number(saved.id),
        procedure_id: null,
        code: saved.code,
        name: saved.name,
        global_name: null,
        requires: saved.requires,
        default_price: Number(saved.default_price),
        global_default_price: null,
        result_finding_type_id: rf ? Number(rf.id) : null,
        result_finding_type_name: rf?.name ?? null,
        active: Boolean(saved.active),
        sort_order: Number(saved.sort_order),
      };
    });
  }

  async updateCustom(
    clinicId: number,
    id: number,
    dto: UpdateClinicProcedureDto,
    actorUserId: number,
  ): Promise<EffectiveProcedureView> {
    return this.ds.transaction(async (m) => {
      const clinicRepo = m.getRepository(ClinicProcedure);
      const row = await clinicRepo.findOne({
        where: { id, clinic_id: clinicId, procedure_id: IsNull() },
        lock: { mode: 'pessimistic_write' },
      });
      if (!row) {
        throw new NotFoundException({
          code: 'CLINIC_PROCEDURE_NOT_FOUND',
          message: 'Procedimiento propio de la clínica no encontrado.',
        });
      }
      if (dto.name !== undefined) row.name = dto.name.trim();
      if (dto.requires !== undefined) row.requires = dto.requires;
      if (dto.default_price !== undefined)
        row.default_price = String(dto.default_price);
      if (dto.sort_order !== undefined) row.sort_order = dto.sort_order;
      if (dto.result_finding_type_id !== undefined) {
        const rf = await this.resolveFinding(m, dto.result_finding_type_id);
        row.result_finding_type_id = rf ? Number(rf.id) : null;
      }
      row.updated_by = actorUserId;
      const saved = await clinicRepo.save(row);

      await this.audit(
        m,
        clinicId,
        actorUserId,
        'clinic_catalog.procedure_updated',
        {
          clinic_procedure_id: Number(saved.id),
          code: saved.code,
        },
      );

      const rfId = saved.result_finding_type_id
        ? Number(saved.result_finding_type_id)
        : null;
      const rf = rfId
        ? await m
            .getRepository(DentalFindingType)
            .findOne({ where: { id: rfId } })
        : null;

      return {
        source: 'custom',
        clinic_procedure_id: Number(saved.id),
        procedure_id: null,
        code: saved.code,
        name: saved.name,
        global_name: null,
        requires: saved.requires,
        default_price: Number(saved.default_price),
        global_default_price: null,
        result_finding_type_id: rfId,
        result_finding_type_name: rf?.name ?? null,
        active: Boolean(saved.active),
        sort_order: Number(saved.sort_order),
      };
    });
  }

  async setStatus(
    clinicId: number,
    id: number,
    active: boolean,
    actorUserId: number,
  ): Promise<{ id: number; active: boolean }> {
    return this.ds.transaction(async (m) => {
      const clinicRepo = m.getRepository(ClinicProcedure);
      const row = await clinicRepo.findOne({
        where: { id, clinic_id: clinicId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!row) {
        throw new NotFoundException({
          code: 'CLINIC_PROCEDURE_NOT_FOUND',
          message: 'Procedimiento de la clínica no encontrado.',
        });
      }
      row.active = active;
      row.updated_by = actorUserId;
      await clinicRepo.save(row);

      await this.audit(
        m,
        clinicId,
        actorUserId,
        'clinic_catalog.procedure_status_changed',
        {
          clinic_procedure_id: Number(row.id),
          code: row.code,
          active,
        },
      );

      return { id: Number(row.id), active };
    });
  }
}
