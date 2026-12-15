import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { ClinicContext } from '../organizacion/clinic-access.service';

@Injectable()
export class DentistryGuard implements CanActivate {
  constructor(private readonly db: DataSource) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { clinicContext } = context
      .switchToHttp()
      .getRequest<{ clinicContext?: ClinicContext }>();
    if (!clinicContext) throw new ForbiddenException();
    const rows = await this.db.query<unknown[]>(
      "SELECT 1 FROM clinic_area_types WHERE clinic_id = ? AND area_code = 'dentistry'",
      [clinicContext.clinic_id],
    );
    if (!rows.length)
      throw new ForbiddenException({
        code: 'CLINIC_PERMISSION_DENIED',
        message: 'Odontología no habilitada.',
      });
    return true;
  }
}
