import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Clinic } from './entities/clinic.entity';
import { ClinicRole } from './entities/clinic-role.entity';
import { ClinicMembership } from './entities/clinic-membership.entity';
import { ClinicMembershipRole } from './entities/clinic-membership-role.entity';
import { ClinicInvitation } from './entities/clinic-invitation.entity';
import { ClinicInvitationRole } from './entities/clinic-invitation-role.entity';
import { PlatformRole } from '../identidad/entities/platform-role.entity';
import { UserPlatformRole } from '../identidad/entities/user-platform-role.entity';
import { SecurityEvent } from '../identidad/entities/security-event.entity';
import { Usuario } from '../gestion/usuarios/entities/usuario.entity';
import { Persona } from '../gestion/personas/entities/persona.entity';
import { UsuariosModule } from '../gestion/usuarios/usuarios.module';
import { PlatformAdminGuard } from '../identidad/guards/platform-admin.guard';
import { SecurityEventsService } from '../identidad/security-events.service';
import { PlatformClinicsController } from './platform-clinics.controller';
import { PlatformClinicsService } from './platform-clinics.service';
import { PlatformRolesController } from './platform-roles.controller';
import { PlatformRolesService } from './platform-roles.service';
import { ClinicPermission } from './entities/clinic-permission.entity';
import { ClinicRolePermission } from './entities/clinic-role-permission.entity';
import {
  PlatformClinicStaffController,
  PublicInvitationsController,
} from './clinic-invitations.controller';
import { ClinicInvitationsService } from './clinic-invitations.service';
import { ClinicMembersService } from './clinic-members.service';
import { ClinicAccessService } from './clinic-access.service';
import { ClinicContextGuard } from './guards/clinic-context.guard';
import { ClinicContextController } from './clinic-context.controller';

/**
 * OD-006 — Organización: plataforma → clínicas (V1-3), invitaciones (INV-1/INV-2) y
 * miembros; contexto clínico X-Clinic-Id (V1-6). Requiere las migraciones 04–07 en la base; sin el esquema de plataforma,
 * /platform/* responde 503 (PlatformAdminGuard).
 */
@Module({
  imports: [
    UsuariosModule,
    TypeOrmModule.forFeature([
      Clinic,
      ClinicRole,
      ClinicPermission,
      ClinicRolePermission,
      ClinicMembership,
      ClinicMembershipRole,
      ClinicInvitation,
      ClinicInvitationRole,
      PlatformRole,
      UserPlatformRole,
      SecurityEvent,
      Usuario,
      Persona,
    ]),
  ],
  controllers: [
    PlatformClinicsController,
    PlatformRolesController,
    PlatformClinicStaffController,
    PublicInvitationsController,
    ClinicContextController,
  ],
  providers: [
    PlatformClinicsService,
    PlatformRolesService,
    PlatformAdminGuard,
    ClinicInvitationsService,
    ClinicMembersService,
    SecurityEventsService,
    ClinicAccessService,
    ClinicContextGuard,
  ],
  exports: [
    PlatformAdminGuard,
    ClinicAccessService,
    ClinicContextGuard,
    TypeOrmModule,
  ],
})
export class OrganizacionModule {}
