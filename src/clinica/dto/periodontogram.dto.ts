import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  PERIO_ESTADOS_PIEZA,
  PERIO_SITIOS,
  type PerioEstadoPieza,
  type PerioSitio,
} from '../entities/periodontograma.entity';
import { text, trim } from './odontogram.dto';

/** Fecha y hora con zona horaria explícita: sin ella el servidor adivinaría. */
const WITH_ZONE = /(Z|[+-]\d{2}:\d{2})$/;

export class CreatePeriodontogramDto {
  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(WITH_ZONE)
  evaluado_at?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  consulta_id?: number;
}

/*
 * Los números y booleanos NO se convierten: "" o false no deben terminar como 0.
 * null u omitido = no registrado.
 */
export class PerioSiteDto {
  @IsIn(PERIO_SITIOS)
  sitio: PerioSitio;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(20)
  sondaje?: number | null;

  @IsOptional()
  @IsInt()
  @Min(-10)
  @Max(20)
  recesion?: number | null;

  @IsOptional()
  @IsBoolean()
  sangrado?: boolean | null;

  @IsOptional()
  @IsBoolean()
  placa?: boolean | null;

  @IsOptional()
  @IsBoolean()
  supuracion?: boolean | null;
}

export class PerioToothDto {
  @IsInt()
  @Min(11)
  @Max(48)
  pieza: number;

  @IsIn(PERIO_ESTADOS_PIEZA)
  estado: PerioEstadoPieza;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(3)
  movilidad?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(3)
  furca_v?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(3)
  furca_l?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(3)
  furca_m?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(3)
  furca_d?: number | null;

  @Transform(text)
  @IsOptional()
  @IsString()
  @MaxLength(300)
  nota?: string | null;

  @IsArray()
  @ArrayMaxSize(6)
  @ArrayUnique((s: PerioSiteDto) => s?.sitio)
  @ValidateNested({ each: true })
  @Type(() => PerioSiteDto)
  sitios: PerioSiteDto[];
}

/** Reemplaza el contenido completo del borrador. */
export class SavePeriodontogramDto {
  @IsInt()
  @Min(1)
  version: number;

  @IsISO8601({ strict: true })
  @Matches(WITH_ZONE)
  evaluado_at: string;

  @Transform(text)
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  observaciones?: string | null;

  @IsArray()
  @ArrayMaxSize(32)
  @ArrayUnique((p: PerioToothDto) => p?.pieza)
  @ValidateNested({ each: true })
  @Type(() => PerioToothDto)
  piezas: PerioToothDto[];
}

export class FinalizePeriodontogramDto {
  @IsInt()
  @Min(1)
  version: number;
}

export class VoidPeriodontogramDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  motivo: string;
}
