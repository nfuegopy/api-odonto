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
 * Base sin las tablas de la vertical clínica (migraciones 09/10 no aplicadas):
 * 503 genérico en lugar de 500 con detalles del driver (fail-closed).
 */
@Injectable()
export class ClinicSchemaMissingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('ClinicSchema');

  intercept(_: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      catchError((error: unknown) => {
        const e = error as { code?: string; driverError?: { code?: string } };
        if (
          e?.code === 'ER_NO_SUCH_TABLE' ||
          e?.driverError?.code === 'ER_NO_SUCH_TABLE'
        ) {
          this.logger.error(
            'Tablas clínicas ausentes (migraciones 09/10 sin aplicar).',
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
