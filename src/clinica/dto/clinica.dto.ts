import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  IsBirthDateParaguay,
  IsPersonName,
} from '../../common/validators/person.validators';
import { DOCUMENT_TYPES } from '../entities/clinic-persona.entity';

/**
 * OD-006 V2/V3 — Contratos de la clínica. clinic_id NUNCA viene del cliente: lo fija
 * ClinicContextGuard (forbidNonWhitelisted rechaza un clinic_id en el body).
 */
const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;
/** '' o null → null (borra el dato opcional); undefined → no se toca. */
const trimOrNull = ({ value }: { value: unknown }): unknown => {
  if (value === null) return null;
  if (typeof value !== 'string') return value;
  const v = value.trim();
  return v === '' ? null : v;
};
const optional = (_: object, v: unknown) => v !== undefined && v !== null;

export const ESPECIALIDADES = [
  'odontologia_general',
  'ortodoncia',
  'endodoncia',
  'periodoncia',
  'odontopediatria',
  'cirugia_bucomaxilofacial',
  'implantologia',
  'protesis',
  'estetica',
  'otra',
] as const;

export const RELACIONES_RESPONSABLE = [
  'madre',
  'padre',
  'tutor_legal',
  'conyuge',
  'otro',
] as const;

export class PersonaDataDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @IsPersonName()
  nombre: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @IsPersonName()
  apellido: string;

  @Transform(trimOrNull)
  @ValidateIf(optional)
  @IsIn(DOCUMENT_TYPES)
  documento_tipo?: string | null;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string'
      ? value.trim().replace(/[.\s]/g, '').toUpperCase() || null
      : value,
  )
  @ValidateIf(optional)
  @IsString()
  @Matches(/^[A-Z0-9-]{3,50}$/, {
    message: 'documento_numero: 3 a 50 letras, números o guiones.',
  })
  documento_numero?: string | null;

  @Transform(trimOrNull)
  @ValidateIf(optional)
  @IsBirthDateParaguay()
  fecha_nacimiento?: string | null;

  @Transform(trimOrNull)
  @ValidateIf(optional)
  @Matches(/^[0-9+()\s-]{6,30}$/, { message: 'telefono inválido.' })
  telefono?: string | null;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() || null : value,
  )
  @ValidateIf(optional)
  @IsEmail()
  @MaxLength(255)
  email?: string | null;

  @Transform(trimOrNull)
  @ValidateIf(optional)
  @IsString()
  @MaxLength(255)
  direccion?: string | null;

  @ValidateIf(optional)
  @IsInt()
  @Min(1)
  ciudad_id?: number | null;

  @ValidateIf(optional)
  @IsInt()
  @Min(1)
  departamento_id?: number | null;
}

/** Alta de paciente: persona nueva (`persona`) o existente de la clínica (`persona_id`). */
export class CreatePatientDto {
  @ValidateIf((o: CreatePatientDto) => o.persona_id === undefined)
  @ValidateNested()
  @Type(() => PersonaDataDto)
  persona?: PersonaDataDto;

  @ValidateIf((o: CreatePatientDto) => o.persona === undefined)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  persona_id?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  responsable_persona_id?: number | null;

  @ValidateIf((o: CreatePatientDto) => o.responsable_persona_id != null)
  @IsIn(RELACIONES_RESPONSABLE)
  responsable_relacion?: string | null;
}

export class UpdatePatientDto {
  @IsOptional()
  @ValidateNested()
  @Type(() => PersonaDataDto)
  persona?: PersonaDataDto;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  responsable_persona_id?: number | null;

  @ValidateIf((o: UpdatePatientDto) => o.responsable_persona_id != null)
  @IsIn(RELACIONES_RESPONSABLE)
  responsable_relacion?: string | null;
}

export class ListQueryDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  q?: string;

  @IsOptional()
  @IsIn(['active', 'inactive'])
  status?: 'active' | 'inactive';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class CandidatesQueryDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  q?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  nombre?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  apellido?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string'
      ? value.trim().replace(/[.\s]/g, '').toUpperCase()
      : value,
  )
  @IsString()
  @MaxLength(50)
  documento_numero?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  fecha_nacimiento?: string;
}

export class CreateProfessionalDto {
  @ValidateIf((o: CreateProfessionalDto) => o.persona_id === undefined)
  @ValidateNested()
  @Type(() => PersonaDataDto)
  persona?: PersonaDataDto;

  @ValidateIf((o: CreateProfessionalDto) => o.persona === undefined)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  persona_id?: number;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() || null : value,
  )
  @ValidateIf(optional)
  @IsString()
  @MaxLength(50)
  matricula?: string | null;

  @IsIn(ESPECIALIDADES)
  especialidad: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  membership_id?: number | null;
}

export class UpdateProfessionalDto {
  @IsOptional()
  @ValidateNested()
  @Type(() => PersonaDataDto)
  persona?: PersonaDataDto;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() || null : value,
  )
  @ValidateIf(optional)
  @IsString()
  @MaxLength(50)
  matricula?: string | null;

  @IsOptional()
  @IsIn(ESPECIALIDADES)
  especialidad?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  membership_id?: number | null;
}

/** Activar/desactivar: operación separada de la edición (permiso propio). */
export class StatusDto {
  @IsIn(['active', 'inactive'])
  status: 'active' | 'inactive';
}

/** Instante con zona explícita (Z u offset): nunca hora local ambigua. */
const ISO_WITH_ZONE =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$/;

export class CreateAppointmentDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  paciente_id: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  profesional_id: number;

  @IsISO8601({ strict: true })
  @Matches(ISO_WITH_ZONE, { message: 'starts_at debe incluir zona horaria.' })
  starts_at: string;

  @Type(() => Number)
  @IsInt()
  @Min(5)
  @Max(480)
  duracion_min: number;

  @Transform(trimOrNull)
  @ValidateIf(optional)
  @IsString()
  @MaxLength(200)
  motivo?: string | null;

  /** Excepción explícita al horario (requiere clinic.appointments.override_schedule). */
  @IsOptional()
  @IsBoolean()
  fuera_de_horario?: boolean;
}

export class RescheduleAppointmentDto {
  @IsISO8601({ strict: true })
  @Matches(ISO_WITH_ZONE, { message: 'starts_at debe incluir zona horaria.' })
  starts_at: string;

  @Type(() => Number)
  @IsInt()
  @Min(5)
  @Max(480)
  duracion_min: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  profesional_id?: number;

  @IsOptional()
  @IsBoolean()
  fuera_de_horario?: boolean;
}

export class CancelAppointmentDto {
  @Transform(trimOrNull)
  @ValidateIf(optional)
  @IsString()
  @MaxLength(200)
  motivo?: string | null;
}

export class AppointmentsQueryDto {
  @IsISO8601({ strict: true })
  @Matches(ISO_WITH_ZONE)
  from: string;

  @IsISO8601({ strict: true })
  @Matches(ISO_WITH_ZONE)
  to: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  profesional_id?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  paciente_id?: number;
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export class ScheduleBlockDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(7)
  dia_semana: number;

  @Matches(HHMM, { message: 'hora_inicio: HH:MM.' })
  hora_inicio: string;

  @Matches(/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/, { message: 'hora_fin: HH:MM.' })
  hora_fin: string;
}

/** Reemplaza el horario semanal completo del profesional (lista vacía = sin horario). */
export class ScheduleDto {
  @IsArray()
  @ArrayMaxSize(28)
  @ValidateNested({ each: true })
  @Type(() => ScheduleBlockDto)
  bloques: ScheduleBlockDto[];
}

export class AgendaSettingsDto {
  @Type(() => Number)
  @IsInt()
  @Min(5)
  @Max(480)
  default_duration_min: number;

  @Type(() => Number)
  @IsIn([5, 10, 15, 20, 30, 60])
  slot_step_min: number;
}

export class AvailabilityQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  profesional_id: number;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  fecha: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(5)
  @Max(480)
  duracion_min?: number;
}

/**
 * Empleados de clínica (recepción, asistentes, personal).
 * `persona_id` reutiliza una persona existente de la MISMA clínica; si no se indica,
 * se debe enviar `persona` para crearla en `clinic_personas`.
 * `membership_id` es opcional y no concede roles ni acceso automáticamente.
 */
export class CreateEmployeeDto {
  @ValidateIf((o: CreateEmployeeDto) => !o.persona_id)
  @ValidateNested()
  @Type(() => PersonaDataDto)
  persona?: PersonaDataDto;

  @ValidateIf((o: CreateEmployeeDto) => !o.persona)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  persona_id?: number;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  @Matches(/^[A-Za-z0-9._-]+$/, {
    message: 'employee_code: solo letras, números, guion, punto o guion bajo.',
  })
  employee_code: string;

  @Transform(trimOrNull)
  @ValidateIf(optional)
  @IsString()
  @MaxLength(150)
  display_name?: string | null;

  @ValidateIf(optional)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  membership_id?: number | null;
}

export class UpdateEmployeeDto {
  @IsOptional()
  @ValidateNested()
  @Type(() => PersonaDataDto)
  persona?: PersonaDataDto;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  persona_id?: number;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  @Matches(/^[A-Za-z0-9._-]+$/, {
    message: 'employee_code: solo letras, números, guion, punto o guion bajo.',
  })
  employee_code?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  display_name?: string;

  @ValidateIf((_, v) => v !== undefined && v !== null)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  membership_id?: number | null;
}

/**
 * H-04: Al desactivar un empleado con membresía activa en la clínica, se exige
 * decisión explícita sobre revocar o conservar el acceso (`revoke_membership`).
 */
export class EmployeeStatusDto {
  @IsIn(['active', 'inactive'])
  status: 'active' | 'inactive';

  @IsOptional()
  @IsBoolean()
  revoke_membership?: boolean;
}
