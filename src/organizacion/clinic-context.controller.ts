import { DataSource } from 'typeorm';
import { Controller, Get, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ClinicMembersService } from './clinic-members.service';
import type { ClinicContext } from './clinic-access.service';
import {
  ClinicContextGuard,
  CurrentClinic,
} from './guards/clinic-context.guard';
import { RequireClinicPermission } from './decorators/require-clinic-permission.decorator';

/**
 * OD-006 V1-6 — Rutas de ámbito clínico. La clínica sale SIEMPRE del contexto
 * validado (encabezado X-Clinic-Id + membresía activa), nunca de la ruta ni del body.
 * 401 sin JWT · 403 sin contexto/acceso/permiso · 400 encabezado mal formado.
 */
@Controller('clinic')
@UseGuards(JwtAuthGuard, ClinicContextGuard)
export class ClinicContextController {
  constructor(
    private readonly members: ClinicMembersService,
    private readonly db: DataSource,
  ) {}

  /** Contexto efectivo actual: Laravel lo usa para revalidar la selección. */
  @Get('context')
  async context(@CurrentClinic() ctx: ClinicContext) {
    if (process.env.CLINIC_DYNAMIC_MENU !== '1') return ctx;
    const rows = await this.db.query<
      { dentistry: number; permiso: string; id: string }[]
    >(
      `SELECT a.dentistry, n.id,n.nombre,n.detalle,n.icono,n.grupo,n.permiso
       FROM (SELECT EXISTS(SELECT 1 FROM clinic_area_types WHERE clinic_id=? AND area_code='dentistry') AS dentistry) a
       LEFT JOIN clinic_navigation n ON n.enabled=1 AND (n.area_code IS NULL
       OR EXISTS (SELECT 1 FROM clinic_area_types ca WHERE ca.clinic_id=? AND ca.area_code=n.area_code))
       ORDER BY n.grupo,n.orden,n.id`,
      [ctx.clinic_id, ctx.clinic_id],
    );
    return {
      ...ctx,
      dentistry: Boolean(rows[0]?.dentistry),
      navigation: rows.filter(
        (row) => row.id && ctx.permissions.includes(row.permiso),
      ),
    };
  }

  @Get('members')
  @RequireClinicPermission('clinic.members.read')
  listMembers(@CurrentClinic() ctx: ClinicContext) {
    return this.members.list(ctx.clinic_id);
  }
}
