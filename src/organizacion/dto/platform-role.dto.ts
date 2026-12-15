import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { TrimText } from '../clinic-role-codes';

/** Alta y edición usan el mismo contrato: el código nunca viene del cliente. */
export class SaveClinicRoleDto {
  @TrimText()
  @IsString({ message: 'Ingresá el nombre del rol.' })
  @IsNotEmpty({ message: 'Ingresá el nombre del rol.' })
  @MinLength(3, { message: 'El nombre debe tener al menos 3 caracteres.' })
  @MaxLength(100, { message: 'El nombre admite hasta 100 caracteres.' })
  @Matches(/\p{L}/u, { message: 'El nombre debe incluir letras.' })
  name: string;

  @IsOptional()
  @TrimText()
  @IsString()
  @MaxLength(500, { message: 'La descripción admite hasta 500 caracteres.' })
  description?: string | null;

  @IsArray({ message: 'Elegí al menos un permiso.' })
  @ArrayMinSize(1, { message: 'Elegí al menos un permiso.' })
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  permission_codes: string[];
}
