import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OrganizacionModule } from '../organizacion/organizacion.module';
import { ClinicPersona } from './entities/clinic-persona.entity';
import { Paciente } from './entities/paciente.entity';
import { Profesional } from './entities/profesional.entity';
import { ClinicEmployee } from '../organizacion/entities/clinic-employee.entity';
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
import { ProcedureCatalog } from './entities/procedure-catalog.entity';
import { ClinicProcedure } from './entities/clinic-procedure.entity';
import { Diagnostico } from './entities/diagnostico.entity';
import { PlanTratamiento } from './entities/plan-tratamiento.entity';
import { PlanItem } from './entities/plan-item.entity';
import { PlanVersion } from './entities/plan-version.entity';
import {
  Periodontograma,
  PeriodontogramaPieza,
  PeriodontogramaSitio,
} from './entities/periodontograma.entity';
import { PeriodontogramService } from './periodontogram.service';
import { ClinicPeriodontogramController } from './periodontogram.controller';
import { OdontogramService } from './odontogram.service';
import { TreatmentsService } from './treatments.service';
import { ClinicOdontogramController } from './odontogram.controller';
import { ClinicTreatmentsController } from './treatments.controller';
import { PlatformClinicalCatalogsController } from './platform-clinical-catalogs.controller';
import { PlatformClinicalCatalogsService } from './platform-clinical-catalogs.service';
import { ClinicProceduresController } from './clinic-procedures.controller';
import { ClinicProceduresService } from './clinic-procedures.service';
import { PersonasService } from './personas.service';
import { PatientsService } from './patients.service';
import { ProfessionalsService } from './professionals.service';
import { EmployeesService } from './employees.service';
import { AppointmentsService } from './appointments.service';
import { ClinicSchemaMissingInterceptor } from './schema-missing.interceptor';
import {
  ClinicAgendaSettingsController,
  ClinicAppointmentsController,
  ClinicEmployeesController,
  ClinicPatientsController,
  ClinicPersonasController,
  ClinicProfessionalsController,
  ClinicSchedulesController,
  ClinicRecordsController,
} from './clinica.controller';

/**
 * OD-006 V2/V3 — Persona de clínica, pacientes, profesionales y agenda. Usa el contexto
 * clínico de OrganizacionModule (ClinicContextGuard). Requiere las migraciones 09–14 (sin 11: agenda sin restricción horaria; sin 13/14: odontograma y tratamientos 503);
 * sin ellas las rutas responden 503.
 */
@Module({
  imports: [
    OrganizacionModule,
    TypeOrmModule.forFeature([
      ClinicPersona,
      Paciente,
      Profesional,
      ClinicEmployee,
      Turno,
      ClinicAgendaSettings,
      ProfesionalHorario,
      Consulta,
      PacienteAntecedentes,
      DentalFindingType,
      Odontograma,
      OdontogramaRegistro,
      Periodontograma,
      PeriodontogramaPieza,
      PeriodontogramaSitio,
      ProcedureCatalog,
      ClinicProcedure,
      Diagnostico,
      PlanTratamiento,
      PlanItem,
      PlanVersion,
    ]),
  ],
  controllers: [
    ClinicPersonasController,
    ClinicPatientsController,
    ClinicProfessionalsController,
    ClinicEmployeesController,
    ClinicAppointmentsController,
    ClinicSchedulesController,
    ClinicAgendaSettingsController,
    ClinicRecordsController,
    ClinicOdontogramController,
    ClinicPeriodontogramController,
    ClinicTreatmentsController,
    PlatformClinicalCatalogsController,
    ClinicProceduresController,
  ],
  providers: [
    PersonasService,
    PatientsService,
    ProfessionalsService,
    EmployeesService,
    AppointmentsService,
    ScheduleService,
    ClinicalRecordsService,
    OdontogramService,
    PeriodontogramService,
    TreatmentsService,
    PlatformClinicalCatalogsService,
    ClinicProceduresService,
    SecurityEventsService,
    ClinicSchemaMissingInterceptor,
  ],
})
export class ClinicaModule {}
