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
  Put,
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
import { EmployeesService } from './employees.service';
import {
  AppointmentsService,
  type AppointmentScope,
} from './appointments.service';
import { ScheduleService } from './schedule.service';
import {
  ClinicalRecordsService,
  type ClinicalActor,
} from './clinical-records.service';
import {
  BackgroundDto,
  CreateConsultationDto,
  TurnoIdsQueryDto,
  UpdateConsultationDto,
  VoidConsultationDto,
} from './dto/clinical-records.dto';
import {
  AgendaSettingsDto,
  AppointmentsQueryDto,
  AvailabilityQueryDto,
  CancelAppointmentDto,
  CandidatesQueryDto,
  CreateAppointmentDto,
  CreateEmployeeDto,
  CreatePatientDto,
  CreateProfessionalDto,
  EmployeeStatusDto,
  ListQueryDto,
  RescheduleAppointmentDto,
  ScheduleDto,
  StatusDto,
  UpdateEmployeeDto,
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
  /** V3b (solo clinic_admin): toda la agenda / excepciones de horario / configuración. */
  appointmentsAll: 'clinic.appointments.manage_all',
  appointmentsOverride: 'clinic.appointments.override_schedule',
  settingsWrite: 'clinic.settings.write',
  /** V4: ficha clínica (dato N5). Propuesta: solo dentist. */
  recordsRead: 'clinic.records.read',
  recordsWrite: 'clinic.records.write',
  /** Catálogo de procedimientos efectivos y propios por clínica. */
  catalogRead: 'clinic.catalog.read',
  catalogWrite: 'clinic.catalog.write',
  /** Periodontograma: permisos propios, separados de la ficha y el odontograma. */
  periodontogramRead: 'clinic.periodontogram.read',
  periodontogramWrite: 'clinic.periodontogram.write',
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

  /**
   * Alcance por petición (desde la base): manage_all = toda la clínica; si no, solo
   * el profesional vinculado a la membresía. Ningún dato del cliente lo amplía.
   */
  private scope(ctx: ClinicContext): Promise<AppointmentScope> {
    return this.appointments.scopeFor(ctx);
  }

  @Get('scope')
  @RequireClinicPermission(P.appointmentsRead)
  async describe(@CurrentClinic() ctx: ClinicContext) {
    return this.appointments.describeScope(
      ctx.clinic_id,
      await this.scope(ctx),
    );
  }

  @Get('availability')
  @RequireClinicPermission(P.appointmentsRead)
  async availability(
    @CurrentClinic() ctx: ClinicContext,
    @Query() q: AvailabilityQueryDto,
  ) {
    return this.appointments.availability(
      ctx.clinic_id,
      q.profesional_id,
      q.fecha,
      q.duracion_min,
      await this.scope(ctx),
    );
  }

  @Get()
  @RequireClinicPermission(P.appointmentsRead)
  async list(
    @CurrentClinic() ctx: ClinicContext,
    @Query() q: AppointmentsQueryDto,
  ) {
    return this.appointments.list(ctx.clinic_id, q, await this.scope(ctx));
  }

  @Get(':id')
  @RequireClinicPermission(P.appointmentsRead)
  async get(@CurrentClinic() ctx: ClinicContext, @id('id') apptId: number) {
    return this.appointments.get(ctx.clinic_id, apptId, await this.scope(ctx));
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequireClinicPermission(P.appointmentsWrite)
  async create(
    @CurrentClinic() ctx: ClinicContext,
    @Body() dto: CreateAppointmentDto,
    @CurrentUser() u: User,
  ) {
    return this.appointments.create(
      ctx.clinic_id,
      dto,
      u.id,
      await this.scope(ctx),
    );
  }

  @Post(':id/reschedule')
  @HttpCode(HttpStatus.OK)
  @RequireClinicPermission(P.appointmentsWrite)
  async reschedule(
    @CurrentClinic() ctx: ClinicContext,
    @id('id') apptId: number,
    @Body() dto: RescheduleAppointmentDto,
    @CurrentUser() u: User,
  ) {
    return this.appointments.reschedule(
      ctx.clinic_id,
      apptId,
      dto,
      u.id,
      await this.scope(ctx),
    );
  }

  @Post(':id/confirm')
  @HttpCode(HttpStatus.OK)
  @RequireClinicPermission(P.appointmentsWrite)
  async confirm(
    @CurrentClinic() ctx: ClinicContext,
    @id('id') apptId: number,
    @CurrentUser() u: User,
  ) {
    return this.appointments.transition(
      ctx.clinic_id,
      apptId,
      'confirmed',
      u.id,
      null,
      await this.scope(ctx),
    );
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequireClinicPermission(P.appointmentsWrite)
  async cancel(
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
      await this.scope(ctx),
    );
  }

  @Post(':id/attended')
  @HttpCode(HttpStatus.OK)
  @RequireClinicPermission(P.appointmentsWrite)
  async attended(
    @CurrentClinic() ctx: ClinicContext,
    @id('id') apptId: number,
    @CurrentUser() u: User,
  ) {
    return this.appointments.transition(
      ctx.clinic_id,
      apptId,
      'attended',
      u.id,
      null,
      await this.scope(ctx),
    );
  }

  @Post(':id/no-show')
  @HttpCode(HttpStatus.OK)
  @RequireClinicPermission(P.appointmentsWrite)
  async noShow(
    @CurrentClinic() ctx: ClinicContext,
    @id('id') apptId: number,
    @CurrentUser() u: User,
  ) {
    return this.appointments.transition(
      ctx.clinic_id,
      apptId,
      'no_show',
      u.id,
      null,
      await this.scope(ctx),
    );
  }
}

/** V3b — Horario semanal de atención de cada profesional. */
@Controller('clinic/professionals/:id/schedule')
@UseGuards(JwtAuthGuard, ClinicContextGuard)
@UseInterceptors(ClinicSchemaMissingInterceptor)
export class ClinicSchedulesController {
  constructor(private readonly schedules: ScheduleService) {}

  @Get()
  @RequireClinicPermission(P.professionalsRead)
  get(@CurrentClinic() ctx: ClinicContext, @id('id') profId: number) {
    return this.schedules.schedule(ctx.clinic_id, profId);
  }

  @Put()
  @RequireClinicPermission(P.professionalsWrite)
  replace(
    @CurrentClinic() ctx: ClinicContext,
    @id('id') profId: number,
    @Body() dto: ScheduleDto,
    @CurrentUser() u: User,
  ) {
    return this.schedules.replaceSchedule(
      ctx.clinic_id,
      profId,
      dto.bloques,
      u.id,
    );
  }
}

/** V3b — Configuración de agenda de la clínica (duración predeterminada y paso). */
@Controller('clinic/agenda-settings')
@UseGuards(JwtAuthGuard, ClinicContextGuard)
@UseInterceptors(ClinicSchemaMissingInterceptor)
export class ClinicAgendaSettingsController {
  constructor(private readonly schedules: ScheduleService) {}

  @Get()
  @RequireClinicPermission(P.appointmentsRead)
  get(@CurrentClinic() ctx: ClinicContext) {
    return this.schedules.settings(ctx.clinic_id);
  }

  @Put()
  @RequireClinicPermission(P.settingsWrite)
  save(
    @CurrentClinic() ctx: ClinicContext,
    @Body() dto: AgendaSettingsDto,
    @CurrentUser() u: User,
  ) {
    return this.schedules.saveSettings(ctx.clinic_id, dto, u.id);
  }
}

/**
 * V4 — Ficha clínica. Dato clínico (N5): clinic.records.read / .write. El autor de una
 * consulta es la ficha profesional vinculada a la membresía del usuario.
 */
@Controller('clinic')
@UseGuards(JwtAuthGuard, ClinicContextGuard)
@UseInterceptors(ClinicSchemaMissingInterceptor)
export class ClinicRecordsController {
  constructor(private readonly records: ClinicalRecordsService) {}

  private actor(ctx: ClinicContext, u: User): ClinicalActor {
    return { userId: u.id, membershipId: ctx.membership_id };
  }

  @Get('patients/:id/clinical-record')
  @RequireClinicPermission(P.recordsRead)
  record(
    @CurrentClinic() ctx: ClinicContext,
    @id('id') pacienteId: number,
    @CurrentUser() u: User,
  ) {
    return this.records.record(ctx.clinic_id, pacienteId, this.actor(ctx, u));
  }

  @Put('patients/:id/clinical-record/background')
  @RequireClinicPermission(P.recordsWrite)
  background(
    @CurrentClinic() ctx: ClinicContext,
    @id('id') pacienteId: number,
    @Body() dto: BackgroundDto,
    @CurrentUser() u: User,
  ) {
    return this.records.saveBackground(
      ctx.clinic_id,
      pacienteId,
      dto,
      this.actor(ctx, u),
    );
  }

  @Get('consultations/by-appointments')
  @RequireClinicPermission(P.recordsRead)
  byAppointments(
    @CurrentClinic() ctx: ClinicContext,
    @Query() q: TurnoIdsQueryDto,
  ) {
    return this.records.consultasPorTurnos(ctx.clinic_id, q.ids);
  }

  @Post('patients/:id/consultations')
  @HttpCode(HttpStatus.CREATED)
  @RequireClinicPermission(P.recordsWrite)
  createConsultation(
    @CurrentClinic() ctx: ClinicContext,
    @id('id') pacienteId: number,
    @Body() dto: CreateConsultationDto,
    @CurrentUser() u: User,
  ) {
    return this.records.createConsultation(
      ctx.clinic_id,
      pacienteId,
      dto,
      this.actor(ctx, u),
    );
  }

  @Patch('consultations/:id')
  @RequireClinicPermission(P.recordsWrite)
  updateConsultation(
    @CurrentClinic() ctx: ClinicContext,
    @id('id') consultaId: number,
    @Body() dto: UpdateConsultationDto,
    @CurrentUser() u: User,
  ) {
    return this.records.updateConsultation(
      ctx.clinic_id,
      consultaId,
      dto,
      this.actor(ctx, u),
    );
  }

  @Post('consultations/:id/complete')
  @HttpCode(HttpStatus.OK)
  @RequireClinicPermission(P.recordsWrite)
  complete(
    @CurrentClinic() ctx: ClinicContext,
    @id('id') consultaId: number,
    @CurrentUser() u: User,
  ) {
    return this.records.completeConsultation(
      ctx.clinic_id,
      consultaId,
      this.actor(ctx, u),
    );
  }

  @Post('consultations/:id/void')
  @HttpCode(HttpStatus.OK)
  @RequireClinicPermission(P.recordsWrite)
  void(
    @CurrentClinic() ctx: ClinicContext,
    @id('id') consultaId: number,
    @Body() dto: VoidConsultationDto,
    @CurrentUser() u: User,
  ) {
    return this.records.voidConsultation(
      ctx.clinic_id,
      consultaId,
      dto.motivo,
      this.actor(ctx, u),
    );
  }
}

/**
 * Empleados de la clínica del contexto (recepción, asistentes, personal).
 * Reutiliza permisos administrativos existentes (no toca permisos clínicos):
 * - lectura: `clinic.members.read`
 * - escritura: `clinic.professionals.write` (solo `clinic_admin`)
 */
@Controller('clinic/employees')
@UseGuards(JwtAuthGuard, ClinicContextGuard)
@UseInterceptors(ClinicSchemaMissingInterceptor)
export class ClinicEmployeesController {
  constructor(private readonly employees: EmployeesService) {}

  @Get()
  @RequireClinicPermission('clinic.members.read')
  list(@CurrentClinic() ctx: ClinicContext, @Query() q: ListQueryDto) {
    return this.employees.list(ctx.clinic_id, q);
  }

  @Get(':id')
  @RequireClinicPermission('clinic.members.read')
  get(@CurrentClinic() ctx: ClinicContext, @id('id') employeeId: number) {
    return this.employees.get(ctx.clinic_id, employeeId);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequireClinicPermission(P.professionalsWrite)
  create(
    @CurrentClinic() ctx: ClinicContext,
    @Body() dto: CreateEmployeeDto,
    @CurrentUser() u: User,
  ) {
    return this.employees.create(ctx.clinic_id, dto, u.id);
  }

  @Patch(':id')
  @RequireClinicPermission(P.professionalsWrite)
  update(
    @CurrentClinic() ctx: ClinicContext,
    @id('id') employeeId: number,
    @Body() dto: UpdateEmployeeDto,
    @CurrentUser() u: User,
  ) {
    return this.employees.update(ctx.clinic_id, employeeId, dto, u.id);
  }

  @Post(':id/status')
  @HttpCode(HttpStatus.OK)
  @RequireClinicPermission(P.professionalsWrite)
  setStatus(
    @CurrentClinic() ctx: ClinicContext,
    @id('id') employeeId: number,
    @Body() dto: EmployeeStatusDto,
    @CurrentUser() u: User,
  ) {
    return this.employees.setStatus(
      ctx.clinic_id,
      employeeId,
      dto.status,
      u.id,
      dto.revoke_membership,
    );
  }
}
