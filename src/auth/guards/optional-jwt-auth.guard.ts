import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/**
 * Sesión OPCIONAL: si hay un JWT válido, request.user queda cargado (misma estrategia y
 * revalidación que JwtAuthGuard); si no hay token o es inválido, request.user = null y
 * la ruta decide. Nunca concede permisos por sí mismo.
 */
@Injectable()
export class OptionalJwtAuthGuard extends AuthGuard('jwt') {
  handleRequest<TUser = unknown>(
    _err: unknown,
    user: TUser | false,
  ): TUser | null {
    return user || null;
  }
}
