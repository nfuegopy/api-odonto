/* eslint-disable prettier/prettier */

import { PartialType, PickType } from '@nestjs/mapped-types';
import { CreateUsuarioDto } from './create-usuario.dto';

export class UpdateUsuarioDto extends PartialType(
  PickType(CreateUsuarioDto, ['email', 'password', 'persona_id']),
  { skipNullProperties: false },
) {}
