/* eslint-disable prettier/prettier */

import { IsNotEmpty, IsString } from 'class-validator';
import { NormalizedAccountEmail } from '../../gestion/usuarios/dto/create-usuario.dto';

export class LoginDto {
  @NormalizedAccountEmail()
  email: string;

  @IsString()
  @IsNotEmpty()
  password: string;
}
