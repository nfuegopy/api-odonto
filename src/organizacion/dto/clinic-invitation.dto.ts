import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsNotIn,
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
import {
  CLINIC_ROLE_CODE_PATTERN,
  MAX_ROLES_PER_INVITATION,
  PLATFORM_ROLE_CODES,
  RESERVED_CLINIC_ROLE_CODES,
} from '../clinic-role-codes';

const NOT_ASSIGNABLE = [...RESERVED_CLINIC_ROLE_CODES, ...PLATFORM_ROLE_CODES];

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
  @ArrayMaxSize(MAX_ROLES_PER_INVITATION)
  @IsString({ each: true })
  @Matches(CLINIC_ROLE_CODE_PATTERN, { each: true })
  @IsNotIn(NOT_ASSIGNABLE, { each: true })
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
  @IsString()
  @Matches(CLINIC_ROLE_CODE_PATTERN)
  @IsNotIn(NOT_ASSIGNABLE)
  role_code: string;
}
