import { registerDecorator } from 'class-validator';

const BCRYPT_MAX_PASSWORD_BYTES = 72;

export function BcryptPasswordLength(): PropertyDecorator {
  return (target, propertyKey) => {
    registerDecorator({
      name: 'bcryptPasswordLength',
      target: target.constructor,
      propertyName: String(propertyKey),
      options: {
        message: 'La contraseña no puede superar los 72 bytes en UTF-8.',
      },
      validator: {
        validate(value: unknown): boolean {
          return (
            typeof value === 'string' &&
            Buffer.byteLength(value, 'utf8') <= BCRYPT_MAX_PASSWORD_BYTES
          );
        },
      },
    });
  };
}
