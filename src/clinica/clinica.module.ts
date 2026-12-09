import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OrganizacionModule } from '../organizacion/organizacion.module';
import { ClinicPersona } from './entities/clinic-persona.entity';
import { Paciente } from './entities/paciente.entity';
import { Profesional } from './entities/profesional.entity';
import { Turno } from './entities/turno.entity';
import { PersonasService } from './personas.service';
import { PatientsService } from './patients.service';
import { ProfessionalsService } from './professionals.service';
import { AppointmentsService } from './appointments.service';
import { ClinicSchemaMissingInterceptor } from './schema-missing.interceptor';
import {
  ClinicAppointmentsController,
  ClinicPatientsController,
  ClinicPersonasController,
  ClinicProfessionalsController,
} from './clinica.controller';

/**
 * OD-006 V2/V3 — Persona de clínica, pacientes, profesionales y agenda. Usa el contexto
 * clínico de OrganizacionModule (ClinicContextGuard). Requiere las migraciones 09 y 10;
 * sin ellas las rutas responden 503.
 */
@Module({
  imports: [
    OrganizacionModule,
    TypeOrmModule.forFeature([ClinicPersona, Paciente, Profesional, Turno]),
  ],
  controllers: [
    ClinicPersonasController,
    ClinicPatientsController,
    ClinicProfessionalsController,
    ClinicAppointmentsController,
  ],
  providers: [
    PersonasService,
    PatientsService,
    ProfessionalsService,
    AppointmentsService,
    ClinicSchemaMissingInterceptor,
  ],
})
export class ClinicaModule {}
