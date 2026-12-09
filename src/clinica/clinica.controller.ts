import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { ClinicContext } from '../organizacion/clinic-access.service';
import {
  ClinicContextGuard,
  CurrentClinic,
} from '../organizacion/guards/clinic-context.guard';
import { RequireClinicPermission } from '../organizacion/decorators/require-clinic-permission.decorator';
import { ClinicSchemaMissingInterceptor } from './schema-missing.interceptor';
import { PersonasService } from './personas.service';
import { PatientsService } from './patients.service';
import { ProfessionalsService } from './professionals.service';
import { AppointmentsService } from './appointments.service';
import {
  AppointmentsQueryDto,
  CancelAppointmentDto,
  CandidatesQueryDto,
  CreateAppointmentDto,
  CreatePatientDto,
  CreateProfessionalDto,
  ListQueryDto,
  RescheduleAppointmentDto,
  StatusDto,
  UpdatePatientDto,
  UpdateProfessionalDto,
} from './dto/clinica.dto';

/**
 * Permisos clínicos de la vertical 2/3 (matriz aprobada 09/12):
 * clinic_admin todos; dentist patients.read/update, professionals.read,
 * appointments.read/write; staff_future ninguno; platform_admin nada implícito.
 */
export const CLINIC_PERMISSIONS = {
  patientsRead: 'clinic.patients.read',
  patientsCreate: 'clinic.patients.create',
  patientsUpdate: 'clinic.patients.update',
  patientsManage: 'clinic.patients.manage',
  professionalsRead: 'clinic.professionals.read',
  professionalsWrite: 'clinic.professionals.write',
  appointmentsRead: 'clinic.appointments.read',
  appointmentsWrite: 'clinic.appointments.write',
} as const;
const P = CLINIC_PERMISSIONS;

const id = (name: string) =>
  Param(
    name,
    new ParseIntPipe({ errorHttpStatusCode: HttpStatus.BAD_REQUEST }),
  );
type User = { id: number };

/*
 * OD-006 V2/V3 — Rutas de la clínica del contexto (X-Clinic-Id revalidado por
 * ClinicContextGuard). clinic_id sale SIEMPRE del contexto. 401 sin JWT · 403 sin
 * acceso/permiso · 404 recurso de otra clínica o inexistente · 409 duplicado o
 * superposición · 422 regla de negocio · 503 módulo sin migrar.
 */

@Controller('clinic/personas')
@UseGuards(JwtAuthGuard, ClinicContextGuard)
@UseInterceptors(ClinicSchemaMissingInterceptor)
export class ClinicPersonasController {
  constructor(private readonly personas: PersonasService) {}

  /** RN-01: posibles duplicados en ESTA clínica antes de dar de alta. */
  @Get('candidates')
  @RequireClinicPermission(P.patientsRead)
  candidates(
    @CurrentClinic() ctx: ClinicContext,
    @Query() q: CandidatesQueryDto,
  ) {
    return this.personas.candidates(ctx.clinic_id, q);
  }
}

@Controller('clinic/patients')
@UseGuards(JwtAuthGuard, ClinicContextGuard)
@UseInterceptors(ClinicSchemaMissingInterceptor)
export class ClinicPatientsController {
  constructor(private readonly patients: PatientsService) {}

  @Get()
  @RequireClinicPermission(P.patientsRead)
  list(@CurrentClinic() ctx: ClinicContext, @Query() q: ListQueryDto) {
    return this.patients.list(ctx.clinic_id, q);
  }

  @Get(':id')
  @RequireClinicPermission(P.patientsRead)
  get(@CurrentClinic() ctx: ClinicContext, @id('id') patientId: number) {
    return this.patients.get(ctx.clinic_id, patientId);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequireClinicPermission(P.patientsCreate)
  create(
    @CurrentClinic() ctx: ClinicContext,
    @Body() dto: CreatePatientDto,
    @CurrentUser() u: User,
  ) {
    return this.patients.create(ctx.clinic_id, dto, u.id);
  }

  @Patch(':id')
  @RequireClinicPermission(P.patientsUpdate)
  update(
    @CurrentClinic() ctx: ClinicContext,
    @id('id') patientId: number,
    @Body() dto: UpdatePatientDto,
  ) {
    return this.patients.update(ctx.clinic_id, patientId, dto);
  }

  /** Activar/desactivar: permiso propio (la edición de datos no lo incluye). */
  @Post(':id/status')
  @HttpCode(HttpStatus.OK)
  @RequireClinicPermission(P.patientsManage)
  setStatus(
    @CurrentClinic() ctx: ClinicContext,
    @id('id') patientId: number,
    @Body() dto: StatusDto,
  ) {
    return this.patients.setStatus(ctx.clinic_id, patientId, dto.status);
  }
}

@Controller('clinic/professionals')
@UseGuards(JwtAuthGuard, ClinicContextGuard)
@UseInterceptors(ClinicSchemaMissingInterceptor)
export class ClinicProfessionalsController {
  constructor(private readonly professionals: ProfessionalsService) {}

  @Get()
  @RequireClinicPermission(P.professionalsRead)
  list(@CurrentClinic() ctx: ClinicContext, @Query() q: ListQueryDto) {
    return this.professionals.list(ctx.clinic_id, q);
  }

  @Get(':id')
  @RequireClinicPermission(P.professionalsRead)
  get(@CurrentClinic() ctx: ClinicContext, @id('id') profId: number) {
    return this.professionals.get(ctx.clinic_id, profId);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequireClinicPermission(P.professionalsWrite)
  create(
    @CurrentClinic() ctx: ClinicContext,
    @Body() dto: CreateProfessionalDto,
    @CurrentUser() u: User,
  ) {
    return this.professionals.create(ctx.clinic_id, dto, u.id);
  }

  @Patch(':id')
  @RequireClinicPermission(P.professionalsWrite)
  update(
    @CurrentClinic() ctx: ClinicContext,
    @id('id') profId: number,
    @Body() dto: UpdateProfessionalDto,
  ) {
    return this.professionals.update(ctx.clinic_id, profId, dto);
  }

  @Post(':id/status')
  @HttpCode(HttpStatus.OK)
  @RequireClinicPermission(P.professionalsWrite)
  setStatus(
    @CurrentClinic() ctx: ClinicContext,
    @id('id') profId: number,
    @Body() dto: StatusDto,
  ) {
    return this.professionals.setStatus(ctx.clinic_id, profId, dto.status);
  }
}

@Controller('clinic/appointments')
@UseGuards(JwtAuthGuard, ClinicContextGuard)
@UseInterceptors(ClinicSchemaMissingInterceptor)
export class ClinicAppointmentsController {
  constructor(private readonly appointments: AppointmentsService) {}

  @Get()
  @RequireClinicPermission(P.appointmentsRead)
  list(@CurrentClinic() ctx: ClinicContext, @Query() q: AppointmentsQueryDto) {
    return this.appointments.list(ctx.clinic_id, q);
  }

  @Get(':id')
  @RequireClinicPermission(P.appointmentsRead)
  get(@CurrentClinic() ctx: ClinicContext, @id('id') apptId: number) {
    return this.appointments.get(ctx.clinic_id, apptId);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequireClinicPermission(P.appointmentsWrite)
  create(
    @CurrentClinic() ctx: ClinicContext,
    @Body() dto: CreateAppointmentDto,
    @CurrentUser() u: User,
  ) {
    return this.appointments.create(ctx.clinic_id, dto, u.id);
  }

  @Post(':id/reschedule')
  @HttpCode(HttpStatus.OK)
  @RequireClinicPermission(P.appointmentsWrite)
  reschedule(
    @CurrentClinic() ctx: ClinicContext,
    @id('id') apptId: number,
    @Body() dto: RescheduleAppointmentDto,
    @CurrentUser() u: User,
  ) {
    return this.appointments.reschedule(ctx.clinic_id, apptId, dto, u.id);
  }

  @Post(':id/confirm')
  @HttpCode(HttpStatus.OK)
  @RequireClinicPermission(P.appointmentsWrite)
  confirm(
    @CurrentClinic() ctx: ClinicContext,
    @id('id') apptId: number,
    @CurrentUser() u: User,
  ) {
    return this.appointments.transition(
      ctx.clinic_id,
      apptId,
      'confirmed',
      u.id,
    );
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequireClinicPermission(P.appointmentsWrite)
  cancel(
    @CurrentClinic() ctx: ClinicContext,
    @id('id') apptId: number,
    @Body() dto: CancelAppointmentDto,
    @CurrentUser() u: User,
  ) {
    return this.appointments.transition(
      ctx.clinic_id,
      apptId,
      'cancelled',
      u.id,
      dto.motivo ?? null,
    );
  }

  @Post(':id/attended')
  @HttpCode(HttpStatus.OK)
  @RequireClinicPermission(P.appointmentsWrite)
  attended(
    @CurrentClinic() ctx: ClinicContext,
    @id('id') apptId: number,
    @CurrentUser() u: User,
  ) {
    return this.appointments.transition(
      ctx.clinic_id,
      apptId,
      'attended',
      u.id,
    );
  }

  @Post(':id/no-show')
  @HttpCode(HttpStatus.OK)
  @RequireClinicPermission(P.appointmentsWrite)
  noShow(
    @CurrentClinic() ctx: ClinicContext,
    @id('id') apptId: number,
    @CurrentUser() u: User,
  ) {
    return this.appointments.transition(ctx.clinic_id, apptId, 'no_show', u.id);
  }
}
