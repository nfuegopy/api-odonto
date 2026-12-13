import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const CLINIC_PROCEDURE_REQUIRES = ['none', 'tooth', 'surface'] as const;
const CODE_RE = /^[a-z][a-z0-9_]{1,39}$/;

/** Override de un procedimiento global para la clínica activa (`clinic_id` sale solo del contexto). */
export class UpsertGlobalProcedureOverrideDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name?: string;

  @IsInt()
  @Min(0)
  @Max(999_999_999)
  default_price: number;

  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(65535)
  sort_order?: number;
}

/** Procedimiento exclusivo de la clínica activa (`procedure_id = NULL`). */
export class CreateClinicProcedureDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  @Matches(CODE_RE, {
    message:
      'El código debe estar en minúsculas (letras, números o _) y comenzar con letra.',
  })
  code: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name: string;

  @IsIn(CLINIC_PROCEDURE_REQUIRES)
  requires: (typeof CLINIC_PROCEDURE_REQUIRES)[number];

  @IsInt()
  @Min(0)
  @Max(999_999_999)
  default_price: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  result_finding_type_id?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(65535)
  sort_order?: number;
}

export class UpdateClinicProcedureDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name?: string;

  @IsOptional()
  @IsIn(CLINIC_PROCEDURE_REQUIRES)
  requires?: (typeof CLINIC_PROCEDURE_REQUIRES)[number];

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(999_999_999)
  default_price?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  result_finding_type_id?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(65535)
  sort_order?: number;
}

export class ClinicProcedureStatusDto {
  @IsBoolean()
  active: boolean;
}
