import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Observable, catchError, throwError } from 'rxjs';

/**
 * Base sin las tablas o columnas requeridas de la vertical clínica (por ejemplo,
 * migraciones 09/10 o 15 no aplicadas): 503 genérico en lugar de 500 con detalles
 * del driver (fail-closed).
 */
@Injectable()
export class ClinicSchemaMissingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('ClinicSchema');

  intercept(_: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      catchError((error: unknown) => {
        const e = error as { code?: string; driverError?: { code?: string } };
        const code = e?.driverError?.code ?? e?.code;
        if (code === 'ER_NO_SUCH_TABLE' || code === 'ER_BAD_FIELD_ERROR') {
          this.logger.error(
            code === 'ER_NO_SUCH_TABLE'
              ? 'Tablas clínicas ausentes (migraciones 09/10 sin aplicar).'
              : 'Columnas clínicas ausentes (migración pendiente sin aplicar, p. ej. migración 15).',
          );
          return throwError(
            () =>
              new ServiceUnavailableException({
                code: 'CLINIC_MODULE_UNAVAILABLE',
                message:
                  'Este módulo todavía no está habilitado en el servidor.',
              }),
          );
        }
        return throwError(() => error);
      }),
    );
  }
}
