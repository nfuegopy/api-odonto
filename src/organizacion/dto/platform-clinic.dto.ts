import { Transform, Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { CLINIC_STATUSES } from '../entities/clinic.entity';

/**
 * OD-006 V1-3 — Contratos de plataforma para clínicas (G06).
 * - name: obligatorio, 1–150 caracteres tras recortar.
 * - code: opcional; se normaliza a minúsculas (R-L3-12); 2–64 caracteres
 *   [a-z0-9_-], empieza y termina en alfanumérico. Vacío = sin código.
 * - status al crear: `active` por solicitud explícita
 *   o `suspended`. `disabled` no se admite en el alta (R-L3-01).
 */
export const CLINIC_CODE_PATTERN = /^[a-z0-9](?:[a-z0-9_-]{0,62}[a-z0-9])$/;
export const CREATABLE_CLINIC_STATUSES = ['active', 'suspended'] as const;

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class ClinicStatusDto {
  @IsIn(['active', 'suspended', 'disabled'])
  status: 'active' | 'suspended' | 'disabled';
}

export class CreateClinicDto {
  @ValidateIf((_, v) => v !== undefined)
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @Matches(/^[a-z][a-z0-9_]{0,47}$/, { each: true })
  area_codes?: string[];

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name: string;

  @Transform(({ value }: { value: unknown }) => {
    if (value === null || value === undefined) return undefined;
    if (typeof value !== 'string') return value;
    const v = value.trim().toLowerCase();
    return v === '' ? undefined : v;
  })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @Matches(CLINIC_CODE_PATTERN, {
    message:
      'code debe tener 2 a 64 caracteres: letras, números, guion o guion bajo, empezando y terminando en letra o número.',
  })
  code?: string;

  @IsOptional()
  @IsIn(CREATABLE_CLINIC_STATUSES)
  status?: (typeof CREATABLE_CLINIC_STATUSES)[number];
}

export class ListClinicsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @IsIn(CLINIC_STATUSES)
  status?: (typeof CLINIC_STATUSES)[number];
}
