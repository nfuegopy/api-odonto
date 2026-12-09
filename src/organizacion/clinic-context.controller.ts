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
  constructor(private readonly members: ClinicMembersService) {}

  /** Contexto efectivo actual: Laravel lo usa para revalidar la selección. */
  @Get('context')
  context(@CurrentClinic() ctx: ClinicContext) {
    return ctx;
  }

  @Get('members')
  @RequireClinicPermission('clinic.members.read')
  listMembers(@CurrentClinic() ctx: ClinicContext) {
    return this.members.list(ctx.clinic_id);
  }
}
