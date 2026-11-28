/* eslint-disable prettier/prettier */

import { applyDecorators } from '@nestjs/common';
import {
  IsEmail,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsString,
  ValidateIf,
  ValidateNested,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { CreatePersonaDto } from '../../personas/dto/create-persona.dto';
import { BcryptPasswordLength } from '../../../auth/dto/bcrypt-password-length.validator';

export function NormalizedAccountEmail(): PropertyDecorator {
  return applyDecorators(
    Transform(({ value }) =>
      typeof value === 'string' && /^[\x20-\x7e]+$/.test(value)
        ? value.trim().toLowerCase()
        : value,
    ),
    IsEmail(),
    Matches(/^[\x21-\x7e]+$/),
    MaxLength(255),
  );
}

export class CreateUsuarioDto {
  @NormalizedAccountEmail()
  email: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres' })
  @BcryptPasswordLength()
  password: string;

  @IsNumber()
  @ValidateIf((_, value) => value !== undefined)
  persona_id?: number;

  @ValidateIf((_, value) => value !== undefined)
  @IsObject()
  @ValidateNested()
  @Type(() => CreatePersonaDto)
  persona?: CreatePersonaDto;
}
