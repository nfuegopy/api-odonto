import {
  IsNotEmpty,
  IsString,
  MaxLength,
  MinLength,
  ValidationArguments,
  registerDecorator,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { NormalizedAccountEmail } from '../../gestion/usuarios/dto/create-usuario.dto';
import { IsPersonName } from '../../common/validators/person.validators';
import { BcryptPasswordLength } from './bcrypt-password-length.validator';

/** OD-006-B (V1-5): DTOs públicos con allowlist estricta (forbidNonWhitelisted). */

function SameAs(property: string): PropertyDecorator {
  return (object, propertyName) =>
    registerDecorator({
      name: 'sameAs',
      target: object.constructor,
      propertyName: propertyName as string,
      constraints: [property],
      options: { message: 'La confirmación de contraseña no coincide.' },
      validator: {
        validate(value: unknown, args: ValidationArguments) {
          const [other] = args.constraints as [string];
          return (
            typeof value === 'string' &&
            value === (args.object as Record<string, unknown>)[other]
          );
        },
      },
    });
}

const trimString = Transform(({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value,
);

export class RegisterDto {
  @NormalizedAccountEmail()
  email: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres' })
  @BcryptPasswordLength()
  password: string;

  @IsString()
  @SameAs('password')
  password_confirmation: string;

  @trimString
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @IsPersonName()
  nombre: string;

  @trimString
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @IsPersonName()
  apellido: string;
}

export class ResendVerificationDto {
  @NormalizedAccountEmail()
  email: string;
}

export class ConfirmEmailDto {
  // 32 bytes en base64url = 43 caracteres; se admite un margen sin revelar formato.
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  token: string;
}

/** V1-2a: activación de cuenta creada por un flujo administrativo. */
export class ActivateAccountDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  token: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres' })
  @BcryptPasswordLength()
  password: string;

  @IsString()
  @SameAs('password')
  password_confirmation: string;
}
