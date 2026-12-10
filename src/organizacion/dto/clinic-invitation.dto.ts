import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { NormalizedAccountEmail } from '../../gestion/usuarios/dto/create-usuario.dto';
import { BcryptPasswordLength } from '../../auth/dto/bcrypt-password-length.validator';
import { IsPersonName } from '../../common/validators/person.validators';
import { INVITABLE_ROLE_CODES } from '../clinic-invitations.service';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

/** OD-006 INV-1: la clínica viene de la ruta; nunca del cuerpo. */
export class CreateInvitationDto {
  @NormalizedAccountEmail()
  email: string;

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

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(INVITABLE_ROLE_CODES.length)
  @IsIn(INVITABLE_ROLE_CODES, { each: true })
  role_codes: string[];
}

export class ListInvitationsQueryDto {
  @IsOptional()
  @IsIn(['pending', 'accepted', 'revoked', 'expired'])
  status?: string;
}

const TOKEN = /^[A-Za-z0-9_-]{16,128}$/;

export class InvitationTokenDto {
  @IsString()
  @Matches(TOKEN, { message: 'La invitación es inválida.' })
  token: string;
}

/** OD-006 INV-2: contraseña solo para cuentas nuevas (pending_email). */
export class AcceptInvitationDto extends InvitationTokenDto {
  @ValidateIf((o: AcceptInvitationDto) => o.password !== undefined)
  @IsString()
  @IsNotEmpty()
  @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres' })
  @BcryptPasswordLength()
  password?: string;

  @ValidateIf((o: AcceptInvitationDto) => o.password !== undefined)
  @IsString()
  @Matches(/.*/)
  password_confirmation?: string;
}

/** Multirrol: rol a agregar a un miembro (solo roles asignables, nunca staff_future). */
export class MemberRoleDto {
  @IsIn(INVITABLE_ROLE_CODES)
  role_code: string;
}
