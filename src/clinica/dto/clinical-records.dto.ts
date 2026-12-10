import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { CONDICIONES_ODONTOLOGICAS } from '../entities/paciente-antecedentes.entity';

/** Texto clínico: recorta; '' o null → null (borra); undefined → no se toca. */
const text = ({ value }: { value: unknown }): unknown => {
  if (value === null) return null;
  if (typeof value !== 'string') return value;
  const v = value.trim();
  return v === '' ? null : v;
};
const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;
const present = (_: object, v: unknown) => v !== undefined && v !== null;

/** OD-006 V4 — Antecedentes odontológicos (reemplazo completo). */
export class BackgroundDto {
  @IsArray()
  @ArrayMaxSize(CONDICIONES_ODONTOLOGICAS.length)
  @IsIn(CONDICIONES_ODONTOLOGICAS, { each: true })
  condiciones: string[];

  @Transform(text)
  @ValidateIf(present)
  @IsString()
  @MaxLength(2000)
  alergias?: string | null;

  @Transform(text)
  @ValidateIf(present)
  @IsString()
  @MaxLength(2000)
  medicacion?: string | null;

  @Transform(text)
  @ValidateIf(present)
  @IsString()
  @MaxLength(4000)
  otros?: string | null;
}

export class CreateConsultationDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  motivo: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  turno_id?: number;

  @Transform(text)
  @ValidateIf(present)
  @IsString()
  @MaxLength(10000)
  evolucion?: string | null;

  @Transform(text)
  @ValidateIf(present)
  @IsString()
  @MaxLength(5000)
  observaciones?: string | null;
}

export class UpdateConsultationDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  motivo?: string;

  @Transform(text)
  @ValidateIf(present)
  @IsString()
  @MaxLength(10000)
  evolucion?: string | null;

  @Transform(text)
  @ValidateIf(present)
  @IsString()
  @MaxLength(5000)
  observaciones?: string | null;
}

export class VoidConsultationDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  motivo: string;
}

/** Agenda: ids de turnos (separados por coma, máximo 200). */
export class TurnoIdsQueryDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string'
      ? value.split(',').map((v) => Number(v.trim()))
      : value,
  )
  @IsArray()
  @ArrayMaxSize(200)
  @IsInt({ each: true })
  @Min(1, { each: true })
  ids: number[];
}
