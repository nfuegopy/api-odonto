import {
  IsArray,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { IsPersonName } from '../../../common/validators/person.validators';
import { UpdateDocumentoDto } from './update-documento.dto';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class UpdatePersonaDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  @IsPersonName()
  nombre?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  @IsPersonName()
  apellido?: string;

  @IsString()
  @IsOptional()
  telefono?: string;

  @IsString()
  @IsOptional()
  direccion?: string;

  @IsNumber()
  @IsOptional()
  ciudad_id?: number;

  @IsNumber()
  @IsOptional()
  departamento_id?: number;

  @IsArray()
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => UpdateDocumentoDto)
  documentos?: UpdateDocumentoDto[];
}
