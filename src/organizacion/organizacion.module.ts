import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Clinic } from './entities/clinic.entity';
import { PlatformRole } from '../identidad/entities/platform-role.entity';
import { UserPlatformRole } from '../identidad/entities/user-platform-role.entity';
import { PlatformAdminGuard } from '../identidad/guards/platform-admin.guard';
import { PlatformClinicsController } from './platform-clinics.controller';
import { PlatformClinicsService } from './platform-clinics.service';

/**
 * OD-006 V1-3 — Organización (plataforma → clínicas).
 * Registra SOLO las entidades que usa: Clinic y las de rol de plataforma (guard).
 * Requiere las migraciones 04/05 en la base; sin ellas, /platform/* responde 503.
 */
@Module({
  imports: [TypeOrmModule.forFeature([Clinic, PlatformRole, UserPlatformRole])],
  controllers: [PlatformClinicsController],
  providers: [PlatformClinicsService, PlatformAdminGuard],
  exports: [PlatformAdminGuard, TypeOrmModule],
})
export class OrganizacionModule {}
