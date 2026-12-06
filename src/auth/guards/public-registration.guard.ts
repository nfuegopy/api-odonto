import { CanActivate, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * El registro público y su reenvío de verificación quedan CERRADOS por defecto
 * (decisión del propietario, 06/12: B8 sin ratificar). Solo se habilitan con
 * `PUBLIC_REGISTRATION_ENABLED=true` explícito. Cerrado responde 404, como si la
 * ruta no existiera, y corre antes de cualquier otra validación del body.
 */
export const PUBLIC_REGISTRATION_FLAG = 'PUBLIC_REGISTRATION_ENABLED' as const;

export function isPublicRegistrationEnabled(raw: unknown): boolean {
  return typeof raw === 'string' && raw.trim().toLowerCase() === 'true';
}

@Injectable()
export class PublicRegistrationGuard implements CanActivate {
  constructor(private readonly configService: ConfigService) {}

  canActivate(): boolean {
    if (
      !isPublicRegistrationEnabled(
        this.configService.get<string>(PUBLIC_REGISTRATION_FLAG),
      )
    ) {
      throw new NotFoundException();
    }
    return true;
  }
}
