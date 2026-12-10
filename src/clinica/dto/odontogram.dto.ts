import { Transform, Type } from 'class-transformer';
import {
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
import { DENTICIONES, type Denticion } from '../entities/odontograma.entity';
import {
  SUPERFICIES,
  type Superficie,
} from '../entities/odontograma-registro.entity';

/** Texto: recorta; '' o null → null; undefined → no se toca. */
export const text = ({ value }: { value: unknown }): unknown => {
  if (value === null) return null;
  if (typeof value !== 'string') return value;
  const v = value.trim();
  return v === '' ? null : v;
};
export const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;
export const upper = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim().toUpperCase() || null : value;
export const present = (_: object, v: unknown) => v !== undefined && v !== null;

export const CODE = /^[a-z0-9_]{1,40}$/;

// ------------------------------------------------------------------ odontograma (V5)
export class DentitionDto {
  @IsIn(DENTICIONES)
  denticion: Denticion;
}

export class AddFindingDto {
  @Type(() => Number)
  @IsInt()
  @Min(11)
  @Max(85)
  pieza: number;

  @Transform(upper)
  @ValidateIf(present)
  @IsIn(SUPERFICIES)
  superficie?: Superficie | null;

  @Transform(trim)
  @IsString()
  @Matches(CODE)
  finding_code: string;

  @Transform(text)
  @ValidateIf(present)
  @IsString()
  @MaxLength(500)
  nota?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  consulta_id?: number;
}

export class CorrectFindingDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  motivo: string;
}
