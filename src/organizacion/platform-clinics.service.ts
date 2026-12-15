import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, Like, Repository } from 'typeorm';
import { Clinic, ClinicStatus } from './entities/clinic.entity';
import {
  CreateClinicDto,
  ListClinicsQueryDto,
} from './dto/platform-clinic.dto';
import { PaginatedResult } from '../common/interfaces/paginated-result.interface';

export interface PublicClinic {
  id: number;
  name: string;
  code: string | null;
  status: ClinicStatus;
  created_at: Date;
  updated_at: Date;
}

export const CLINIC_CODE_CONFLICT_MESSAGE =
  'Ya existe una clínica con ese código.';
export const CLINIC_NOT_FOUND_MESSAGE = 'Clínica no encontrada.';
const DEFAULT_LIMIT = 20;

export function toPublicClinic(c: Clinic): PublicClinic {
  return {
    id: c.id,
    name: c.name,
    code: c.code,
    status: c.status,
    created_at: c.created_at,
    updated_at: c.updated_at,
  };
}

/** Escapa comodines de LIKE (MySQL usa `\` como escape por defecto). */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (m) => `\\${m}`);
}

function isDuplicate(error: unknown): boolean {
  const e = error as { code?: string; driverError?: { code?: string } };
  return e?.code === 'ER_DUP_ENTRY' || e?.driverError?.code === 'ER_DUP_ENTRY';
}

/**
 * OD-006 V1-3 — Alta y consulta de clínicas por el administrador de plataforma.
 * No crea membresías ni roles: el platform_admin no obtiene acceso clínico.
 */
@Injectable()
export class PlatformClinicsService {
  constructor(
    @InjectRepository(Clinic)
    private readonly clinics: Repository<Clinic>,
  ) {}

  async create(dto: CreateClinicDto): Promise<PublicClinic> {
    const code = dto.code ?? null;
    if (code !== null && (await this.clinics.count({ where: { code } })) > 0) {
      throw new ConflictException(CLINIC_CODE_CONFLICT_MESSAGE);
    }
    try {
      const saved = await this.clinics.manager.transaction(async (manager) => {
        const row = await manager.getRepository(Clinic).save(
          this.clinics.create({
            name: dto.name,
            code,
            // G06: status sin default en la base; siempre explícito.
            status: dto.status ?? 'suspended',
          }),
        );
        for (const code of dto.area_codes ?? ['dentistry']) {
          const result = await manager.query<{ affectedRows: number }>(
            'INSERT INTO clinic_area_types (clinic_id, area_code) SELECT ?, code FROM area_types WHERE code = ?',
            [row.id, code],
          );
          if (!result.affectedRows)
            throw new BadRequestException('Área clínica inexistente.');
        }
        return row;
      });
      // Relee para devolver los timestamps reales de la base.
      const fresh = await this.clinics.findOne({ where: { id: saved.id } });
      return toPublicClinic(fresh ?? saved);
    } catch (error) {
      // Carrera entre dos altas con el mismo código: UNIQUE uq_clinics_code.
      if (isDuplicate(error))
        throw new ConflictException(CLINIC_CODE_CONFLICT_MESSAGE);
      throw error;
    }
  }

  async list(
    query: ListClinicsQueryDto,
  ): Promise<PaginatedResult<PublicClinic>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? DEFAULT_LIMIT;
    const base: FindOptionsWhere<Clinic> = query.status
      ? { status: query.status }
      : {};
    const where: FindOptionsWhere<Clinic> | FindOptionsWhere<Clinic>[] =
      query.search
        ? [
            { ...base, name: Like(`%${escapeLike(query.search)}%`) },
            {
              ...base,
              code: Like(`%${escapeLike(query.search.toLowerCase())}%`),
            },
          ]
        : base;
    const [rows, total] = await this.clinics.findAndCount({
      where,
      order: { name: 'ASC', id: 'ASC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return {
      data: rows.map(toPublicClinic),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async setStatus(id: number, status: ClinicStatus) {
    const result = await this.clinics.update({ id }, { status });
    if (!result.affected) throw new NotFoundException(CLINIC_NOT_FOUND_MESSAGE);
    return this.findOne(id);
  }

  async findOne(id: number): Promise<PublicClinic> {
    const clinic = await this.clinics.findOne({ where: { id } });
    if (!clinic) throw new NotFoundException(CLINIC_NOT_FOUND_MESSAGE);
    return toPublicClinic(clinic);
  }
}
