/* eslint-disable prettier/prettier */
import { NormalizedAccountEmail } from '../../gestion/usuarios/dto/create-usuario.dto';

export class ForgotPasswordDto {
  @NormalizedAccountEmail()
  email: string;
}
