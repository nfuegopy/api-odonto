import { Transform, Type } from 'class-transformer';
import {
  IsDateString,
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
import {
  SUPERFICIES,
  type Superficie,
} from '../entities/odontograma-registro.entity';
import { present, text, trim, upper } from './odontogram.dto';

/** Tope de importes en guaraníes (enteros, sin decimales). */
export const MAX_PYG = 999_999_999_999;

// ------------------------------------------------------------------ diagnósticos (V6)
export class CreateDiagnosisDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  descripcion: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(11)
  @Max(85)
  pieza?: number;

  @Transform(upper)
  @ValidateIf(present)
  @IsIn(SUPERFICIES)
  superficie?: Superficie | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  odontograma_registro_id?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  consulta_id?: number;
}

export class DiagnosisStatusDto {
  @IsIn(['resolved', 'voided'])
  status: 'resolved' | 'voided';

  @Transform(text)
  @ValidateIf(
    (o: DiagnosisStatusDto, v) => o.status === 'voided' || present(o, v),
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  motivo?: string | null;
}

// ------------------------------------------------------------------ planes (V6)
export class CreatePlanDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  titulo: string;

  @Transform(text)
  @ValidateIf(present)
  @IsString()
  @MaxLength(5000)
  observaciones?: string | null;
}

/** Motivo: obligatorio (lo exige el servicio) si el plan ya fue aceptado o está en curso. */
class ReasonDto {
  @Transform(text)
  @ValidateIf(present)
  @IsString()
  @MaxLength(300)
  motivo?: string | null;
}

export class UpdatePlanDto extends ReasonDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  titulo?: string;

  @Transform(text)
  @ValidateIf(present)
  @IsString()
  @MaxLength(5000)
  observaciones?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_PYG)
  descuento?: number;

  @Transform(text)
  @ValidateIf(present)
  @IsString()
  @MaxLength(300)
  descuento_motivo?: string | null;
}

export class ItemPriceDto {
  @IsInt()
  @Min(0)
  @Max(MAX_PYG)
  precio_unitario: number;
}

export class AddPlanItemDto extends ReasonDto {
  @Transform(trim)
  @IsString()
  @Matches(/^(?:[a-z0-9_]{1,40}|local:[1-9][0-9]{0,9})$/)
  procedure_code: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(11)
  @Max(85)
  pieza?: number;

  @Transform(upper)
  @ValidateIf(present)
  @IsIn(SUPERFICIES)
  superficie?: Superficie | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  diagnostico_id?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  etapa?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(999)
  orden?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_PYG)
  precio_unitario?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(99)
  cantidad?: number;

  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  fecha_prevista?: string;

  @Transform(text)
  @ValidateIf(present)
  @IsString()
  @MaxLength(2000)
  notas?: string | null;
}

export class RequiredReasonDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  motivo: string;
}

export class DecidePlanDto {
  @IsIn(['accepted', 'rejected'])
  decision: 'accepted' | 'rejected';

  @Transform(text)
  @ValidateIf(present)
  @IsString()
  @MaxLength(300)
  nota?: string | null;
}

export class ItemStatusDto {
  @IsIn(['scheduled', 'in_progress'])
  status: 'scheduled' | 'in_progress';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  turno_id?: number;
}

export class CompleteItemDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  consulta_id?: number;

  @Transform(text)
  @ValidateIf(present)
  @IsString()
  @MaxLength(2000)
  notas?: string | null;
}
