import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, type EntityManager, Repository } from 'typeorm';
import {
  SecurityEventsService,
  type SecurityEventType,
} from '../identidad/security-events.service';
import { DentalFindingType } from './entities/dental-finding-type.entity';
import { ProcedureCatalog } from './entities/procedure-catalog.entity';
import type {
  CreateFindingTypeDto,
  CreateProcedureDto,
  UpdateFindingTypeDto,
  UpdateProcedureDto,
} from './dto/clinical-catalogs-admin.dto';

export interface FindingTypeAdminView {
  id: number;
  code: string;
  name: string;
  applies_to: 'tooth' | 'surface' | 'both';
  category: string;
  color: string;
  is_absence: boolean;
  active: boolean;
  sort_order: number;
}

export interface ProcedureAdminView {
  id: number;
  code: string;
  name: string;
  requires: 'none' | 'tooth' | 'surface';
  default_price: number;
  result_finding_type_id: number | null;
  result_finding_type_name: string | null;
  active: boolean;
  sort_order: number;
}

/**
 * Administración global de catálogos clínicos (`dental_finding_types` y `procedure_catalog`).
 * Exclusiva de `platform_admin`. No expone borrado físico: solo activación/desactivación
 * para preservar el historial clínico y los presupuestos anteriores.
 */
@Injectable()
export class PlatformClinicalCatalogsService {
  constructor(
    @InjectDataSource()
    private readonly ds: DataSource,
    @InjectRepository(DentalFindingType)
    private readonly findings: Repository<DentalFindingType>,
    @InjectRepository(ProcedureCatalog)
    private readonly procedures: Repository<ProcedureCatalog>,
    private readonly events: SecurityEventsService,
  ) {}

  private toFindingView(f: DentalFindingType): FindingTypeAdminView {
    return {
      id: Number(f.id),
      code: f.code,
      name: f.name,
      applies_to: f.applies_to,
      category: f.category,
      color: f.color,
      is_absence: Boolean(f.is_absence),
      active: Boolean(f.active),
      sort_order: Number(f.sort_order),
    };
  }

  private toProcedureView(
    p: ProcedureCatalog,
    findingNames: Map<number, string>,
  ): ProcedureAdminView {
    const resultId =
      p.result_finding_type_id !== null &&
      p.result_finding_type_id !== undefined
        ? Number(p.result_finding_type_id)
        : null;
    return {
      id: Number(p.id),
      code: p.code,
      name: p.name,
      requires: p.requires,
      default_price: Number(p.default_price),
      result_finding_type_id: resultId,
      result_finding_type_name: resultId
        ? (findingNames.get(resultId) ?? null)
        : null,
      active: Boolean(p.active),
      sort_order: Number(p.sort_order),
    };
  }

  private async audit(
    m: EntityManager,
    actorUserId: number,
    eventType: SecurityEventType,
    details: Record<string, string | number | boolean | string[]>,
  ) {
    await this.events.record(m, {
      event_type: eventType,
      result: 'success',
      actor_user_id: actorUserId,
      clinic_id: null,
      details,
    });
  }

  async listFindings(): Promise<FindingTypeAdminView[]> {
    const rows = await this.findings.find({
      order: { sort_order: 'ASC', id: 'ASC' },
    });
    return rows.map((r) => this.toFindingView(r));
  }

  async createFinding(
    dto: CreateFindingTypeDto,
    actorUserId: number,
  ): Promise<FindingTypeAdminView> {
    return this.ds.transaction(async (m) => {
      const repo = m.getRepository(DentalFindingType);
      const code = dto.code.trim().toLowerCase();
      const existing = await repo.findOne({ where: { code } });
      if (existing) {
        throw new ConflictException({
          code: 'FINDING_CODE_DUPLICATE',
          message: 'Ya existe un tipo de hallazgo con ese código.',
        });
      }
      const saved = await repo.save(
        repo.create({
          code,
          name: dto.name.trim(),
          applies_to: dto.applies_to,
          category: dto.category,
          color: dto.color.toUpperCase(),
          is_absence: Boolean(dto.is_absence),
          active: true,
          sort_order: dto.sort_order ?? 100,
        }),
      );
      await this.audit(m, actorUserId, 'catalog.finding_created', {
        finding_id: Number(saved.id),
        code: saved.code,
      });
      return this.toFindingView(saved);
    });
  }

  async updateFinding(
    id: number,
    dto: UpdateFindingTypeDto,
    actorUserId: number,
  ): Promise<FindingTypeAdminView> {
    return this.ds.transaction(async (m) => {
      const repo = m.getRepository(DentalFindingType);
      const finding = await repo.findOne({ where: { id } });
      if (!finding) {
        throw new NotFoundException({
          code: 'FINDING_NOT_FOUND',
          message: 'Tipo de hallazgo no encontrado.',
        });
      }
      if (dto.name !== undefined) finding.name = dto.name.trim();
      if (dto.applies_to !== undefined) finding.applies_to = dto.applies_to;
      if (dto.category !== undefined) finding.category = dto.category;
      if (dto.color !== undefined) finding.color = dto.color.toUpperCase();
      if (dto.is_absence !== undefined) finding.is_absence = dto.is_absence;
      if (dto.sort_order !== undefined) finding.sort_order = dto.sort_order;
      const saved = await repo.save(finding);
      await this.audit(m, actorUserId, 'catalog.finding_updated', {
        finding_id: Number(saved.id),
        code: saved.code,
      });
      return this.toFindingView(saved);
    });
  }

  async setFindingStatus(
    id: number,
    active: boolean,
    actorUserId: number,
  ): Promise<FindingTypeAdminView> {
    return this.ds.transaction(async (m) => {
      const repo = m.getRepository(DentalFindingType);
      const finding = await repo.findOne({ where: { id } });
      if (!finding) {
        throw new NotFoundException({
          code: 'FINDING_NOT_FOUND',
          message: 'Tipo de hallazgo no encontrado.',
        });
      }
      finding.active = active;
      const saved = await repo.save(finding);
      await this.audit(m, actorUserId, 'catalog.finding_status_changed', {
        finding_id: Number(saved.id),
        code: saved.code,
        active,
      });
      return this.toFindingView(saved);
    });
  }

  async listProcedures(): Promise<ProcedureAdminView[]> {
    const [procs, findings] = await Promise.all([
      this.procedures.find({ order: { sort_order: 'ASC', id: 'ASC' } }),
      this.findings.find({ select: { id: true, name: true } }),
    ]);
    const names = new Map(findings.map((f) => [Number(f.id), f.name]));
    return procs.map((p) => this.toProcedureView(p, names));
  }

  private async resolveResultFinding(
    m: EntityManager,
    resultFindingTypeId: number | null | undefined,
  ): Promise<DentalFindingType | null> {
    if (resultFindingTypeId === null || resultFindingTypeId === undefined) {
      return null;
    }
    const found = await m.getRepository(DentalFindingType).findOne({
      where: { id: resultFindingTypeId },
    });
    if (!found) {
      throw new UnprocessableEntityException({
        code: 'RESULT_FINDING_INVALID',
        message: 'El hallazgo resultante indicado no existe.',
      });
    }
    return found;
  }

  async createProcedure(
    dto: CreateProcedureDto,
    actorUserId: number,
  ): Promise<ProcedureAdminView> {
    return this.ds.transaction(async (m) => {
      const repo = m.getRepository(ProcedureCatalog);
      const code = dto.code.trim().toLowerCase();
      const existing = await repo.findOne({ where: { code } });
      if (existing) {
        throw new ConflictException({
          code: 'PROCEDURE_CODE_DUPLICATE',
          message: 'Ya existe un procedimiento con ese código.',
        });
      }
      const resultFinding = await this.resolveResultFinding(
        m,
        dto.result_finding_type_id,
      );
      const saved = await repo.save(
        repo.create({
          code,
          name: dto.name.trim(),
          requires: dto.requires,
          default_price: String(dto.default_price),
          result_finding_type_id: resultFinding
            ? Number(resultFinding.id)
            : null,
          active: true,
          sort_order: dto.sort_order ?? 100,
        }),
      );
      await this.audit(m, actorUserId, 'catalog.procedure_created', {
        procedure_id: Number(saved.id),
        code: saved.code,
      });
      const map = new Map<number, string>();
      if (resultFinding) map.set(Number(resultFinding.id), resultFinding.name);
      return this.toProcedureView(saved, map);
    });
  }

  async updateProcedure(
    id: number,
    dto: UpdateProcedureDto,
    actorUserId: number,
  ): Promise<ProcedureAdminView> {
    return this.ds.transaction(async (m) => {
      const repo = m.getRepository(ProcedureCatalog);
      const proc = await repo.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!proc) {
        throw new NotFoundException({
          code: 'PROCEDURE_NOT_FOUND',
          message: 'Procedimiento no encontrado.',
        });
      }
      if (dto.name !== undefined) proc.name = dto.name.trim();
      if (dto.requires !== undefined) proc.requires = dto.requires;
      if (dto.default_price !== undefined)
        proc.default_price = String(dto.default_price);
      if (dto.sort_order !== undefined) proc.sort_order = dto.sort_order;
      if (dto.result_finding_type_id !== undefined) {
        const rf = await this.resolveResultFinding(
          m,
          dto.result_finding_type_id,
        );
        proc.result_finding_type_id = rf ? Number(rf.id) : null;
      }
      const saved = await repo.save(proc);
      await this.audit(m, actorUserId, 'catalog.procedure_updated', {
        procedure_id: Number(saved.id),
        code: saved.code,
      });
      const map = new Map<number, string>();
      if (saved.result_finding_type_id) {
        const rf = await m.getRepository(DentalFindingType).findOne({
          where: { id: saved.result_finding_type_id },
        });
        if (rf) map.set(Number(rf.id), rf.name);
      }
      return this.toProcedureView(saved, map);
    });
  }

  async setProcedureStatus(
    id: number,
    active: boolean,
    actorUserId: number,
  ): Promise<ProcedureAdminView> {
    return this.ds.transaction(async (m) => {
      const repo = m.getRepository(ProcedureCatalog);
      const proc = await repo.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!proc) {
        throw new NotFoundException({
          code: 'PROCEDURE_NOT_FOUND',
          message: 'Procedimiento no encontrado.',
        });
      }
      proc.active = active;
      const saved = await repo.save(proc);
      await this.audit(m, actorUserId, 'catalog.procedure_status_changed', {
        procedure_id: Number(saved.id),
        code: saved.code,
        active,
      });
      const map = new Map<number, string>();
      if (saved.result_finding_type_id) {
        const rf = await m.getRepository(DentalFindingType).findOne({
          where: { id: saved.result_finding_type_id },
        });
        if (rf) map.set(Number(rf.id), rf.name);
      }
      return this.toProcedureView(saved, map);
    });
  }
}
