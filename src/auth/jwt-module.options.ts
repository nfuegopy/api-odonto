import type { JwtModuleOptions } from '@nestjs/jwt';

/** TTL del access token si `JWT_EXPIRES_IN` falta o está vacío. Nunca sin expiración. */
export const DEFAULT_ACCESS_TOKEN_TTL = '15m' as const;

export interface JwtConfigReader {
  get<T = string>(key: string): T | undefined;
}

/**
 * Opciones del JwtModule (extraídas de AuthModule para probarlas sin arrancar la app).
 * Comportamiento idéntico al factory anterior: secreto desde JWT_SECRET y
 * expiración desde JWT_EXPIRES_IN con fallback seguro de 15 minutos.
 */
export function buildJwtModuleOptions(
  config: JwtConfigReader,
): JwtModuleOptions {
  return {
    secret: config.get<string>('JWT_SECRET'),
    signOptions: {
      expiresIn:
        config.get<string>('JWT_EXPIRES_IN') || DEFAULT_ACCESS_TOKEN_TTL,
    },
  };
}
