import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import { isAssignableClinicRoleCode } from './clinic-role-codes';

/** Código de rol en la URL: forma válida y no reservada (400 si no). */
@Injectable()
export class ClinicRoleCodePipe implements PipeTransform<unknown, string> {
  transform(value: unknown): string {
    if (!isAssignableClinicRoleCode(value))
      throw new BadRequestException({
        code: 'CLINIC_ROLE_INVALID',
        message: 'Rol no asignable.',
      });
    return value;
  }
}
