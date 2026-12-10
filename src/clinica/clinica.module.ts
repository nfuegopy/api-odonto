import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OrganizacionModule } from '../organizacion/organizacion.module';
import { ClinicPersona } from './entities/clinic-persona.entity';
import { Paciente } from './entities/paciente.entity';
import { Profesional } from './entities/profesional.entity';
import { Turno } from './entities/turno.entity';
import { ClinicAgendaSettings } from './entities/clinic-agenda-settings.entity';
import { ProfesionalHorario } from './entities/profesional-horario.entity';
import { ScheduleService } from './schedule.service';
import { ClinicalRecordsService } from './clinical-records.service';
import { SecurityEventsService } from '../identidad/security-events.service';
import { Consulta } from './entities/consulta.entity';
import { PacienteAntecedentes } from './entities/paciente-antecedentes.entity';
import { DentalFindingType } from './entities/dental-finding-type.entity';
import { Odontograma } from './entities/odontograma.entity';
import { OdontogramaRegistro } from './entities/odontograma-registro.entity';
import { OdontogramService } from './odontogram.service';
import { ClinicOdontogramController } from './odontogram.controller';
import { PersonasService } from './personas.service';
import { PatientsService } from './patients.service';
import { ProfessionalsService } from './professionals.service';
import { AppointmentsService } from './appointments.service';
import { ClinicSchemaMissingInterceptor } from './schema-missing.interceptor';
import {
  ClinicAgendaSettingsController,
  ClinicAppointmentsController,
  ClinicPatientsController,
  ClinicPersonasController,
  ClinicProfessionalsController,
  ClinicSchedulesController,
  ClinicRecordsController,
} from './clinica.controller';

/**
 * OD-006 V2/V3 — Persona de clínica, pacientes, profesionales y agenda. Usa el contexto
 * clínico de OrganizacionModule (ClinicContextGuard). Requiere las migraciones 09–13 (sin 11: agenda sin restricción horaria; sin 13: odontograma 503);
 * sin ellas las rutas responden 503.
 */
@Module({
  imports: [
    OrganizacionModule,
    TypeOrmModule.forFeature([
      ClinicPersona,
      Paciente,
      Profesional,
      Turno,
      ClinicAgendaSettings,
      ProfesionalHorario,
      Consulta,
      PacienteAntecedentes,
      DentalFindingType,
      Odontograma,
      OdontogramaRegistro,
    ]),
  ],
  controllers: [
    ClinicPersonasController,
    ClinicPatientsController,
    ClinicProfessionalsController,
    ClinicAppointmentsController,
    ClinicSchedulesController,
    ClinicAgendaSettingsController,
    ClinicRecordsController,
    ClinicOdontogramController,
  ],
  providers: [
    PersonasService,
    PatientsService,
    ProfessionalsService,
    AppointmentsService,
    ScheduleService,
    ClinicalRecordsService,
    OdontogramService,
    SecurityEventsService,
    ClinicSchemaMissingInterceptor,
  ],
})
export class ClinicaModule {}
