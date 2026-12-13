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

export const FINDING_APPLIES_TO = ['tooth', 'surface', 'both'] as const;
export const FINDING_CATEGORIES = [
  'condition',
  'restoration',
  'absence',
  'prosthesis',
  'other',
] as const;
export const PROCEDURE_REQUIRES = ['none', 'tooth', 'surface'] as const;

const CATALOG_CODE_RE = /^[a-z][a-z0-9_]{1,39}$/;
const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

export class CreateFindingTypeDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  @Matches(CATALOG_CODE_RE, {
    message:
      'El código debe estar en minúsculas (letras, números o _) y comenzar con letra.',
  })
  code: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @IsIn(FINDING_APPLIES_TO)
  applies_to: (typeof FINDING_APPLIES_TO)[number];

  @IsIn(FINDING_CATEGORIES)
  category: (typeof FINDING_CATEGORIES)[number];

  @IsString()
  @Matches(HEX_COLOR_RE, {
    message: 'El color debe ser un código hexadecimal válido (#RRGGBB).',
  })
  color: string;

  @IsOptional()
  @IsBoolean()
  is_absence?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(65535)
  sort_order?: number;
}

export class UpdateFindingTypeDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsIn(FINDING_APPLIES_TO)
  applies_to?: (typeof FINDING_APPLIES_TO)[number];

  @IsOptional()
  @IsIn(FINDING_CATEGORIES)
  category?: (typeof FINDING_CATEGORIES)[number];

  @IsOptional()
  @IsString()
  @Matches(HEX_COLOR_RE, {
    message: 'El color debe ser un código hexadecimal válido (#RRGGBB).',
  })
  color?: string;

  @IsOptional()
  @IsBoolean()
  is_absence?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(65535)
  sort_order?: number;
}

export class CreateProcedureDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  @Matches(CATALOG_CODE_RE, {
    message:
      'El código debe estar en minúsculas (letras, números o _) y comenzar con letra.',
  })
  code: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name: string;

  @IsIn(PROCEDURE_REQUIRES)
  requires: (typeof PROCEDURE_REQUIRES)[number];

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

export class UpdateProcedureDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name?: string;

  @IsOptional()
  @IsIn(PROCEDURE_REQUIRES)
  requires?: (typeof PROCEDURE_REQUIRES)[number];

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

export class CatalogActiveStatusDto {
  @IsBoolean()
  active: boolean;
}
