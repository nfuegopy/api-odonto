import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseEnumPipe,
  ParseIntPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';
import { PlatformAdminGuard } from '../identidad/guards/platform-admin.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { ClinicInvitationsService } from './clinic-invitations.service';
import { ClinicMembersService } from './clinic-members.service';
import { INVITABLE_ROLE_CODES } from './clinic-invitations.service';
import {
  AcceptInvitationDto,
  CreateInvitationDto,
  InvitationTokenDto,
  ListInvitationsQueryDto,
  MemberRoleDto,
} from './dto/clinic-invitation.dto';

const id = (name: string) =>
  Param(
    name,
    new ParseIntPipe({ errorHttpStatusCode: HttpStatus.BAD_REQUEST }),
  );

/**
 * OD-006 INV-1 + miembros — administración de plataforma sobre UNA clínica de la ruta.
 * 401 sin JWT · 403 sin platform_admin activo · 404 clínica/recurso ajeno · 409 conflicto ·
 * 400/422 validación. Datos administrativos (cuentas, roles), nunca datos clínicos.
 */
@Controller('platform/clinics/:clinicId')
@UseGuards(JwtAuthGuard, PlatformAdminGuard)
export class PlatformClinicStaffController {
  constructor(
    private readonly invitations: ClinicInvitationsService,
    private readonly members: ClinicMembersService,
  ) {}

  @Post('invitations')
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: 20, ttl: 60 * 1000 } })
  issue(
    @id('clinicId') clinicId: number,
    @Body() dto: CreateInvitationDto,
    @CurrentUser() user: { id: number },
  ) {
    return this.invitations.issue(clinicId, dto, user.id);
  }

  @Get('invitations')
  list(@id('clinicId') clinicId: number, @Query() q: ListInvitationsQueryDto) {
    return this.invitations.list(clinicId, q.status);
  }

  @Post('invitations/:invitationId/resend')
  @HttpCode(HttpStatus.OK)
  resend(
    @id('clinicId') clinicId: number,
    @id('invitationId') invitationId: number,
    @CurrentUser() user: { id: number },
  ) {
    return this.invitations.resend(clinicId, invitationId, user.id);
  }

  @Post('invitations/:invitationId/revoke')
  @HttpCode(HttpStatus.OK)
  revoke(
    @id('clinicId') clinicId: number,
    @id('invitationId') invitationId: number,
    @CurrentUser() user: { id: number },
  ) {
    return this.invitations.revoke(clinicId, invitationId, user.id);
  }

  @Get('members')
  listMembers(@id('clinicId') clinicId: number) {
    return this.members.list(clinicId);
  }

  @Post('members/:membershipId/revoke')
  @HttpCode(HttpStatus.OK)
  revokeMember(
    @id('clinicId') clinicId: number,
    @id('membershipId') membershipId: number,
    @CurrentUser() user: { id: number },
  ) {
    return this.members.revoke(clinicId, membershipId, user.id);
  }

  /** Multirrol: agrega un rol (clinic_admin | dentist) a un miembro activo. */
  @Post('members/:membershipId/roles')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60 * 1000 } })
  grantRole(
    @id('clinicId') clinicId: number,
    @id('membershipId') membershipId: number,
    @Body() dto: MemberRoleDto,
    @CurrentUser() user: { id: number },
  ) {
    return this.members.grantRole(
      clinicId,
      membershipId,
      dto.role_code,
      user.id,
    );
  }

  /** Multirrol: quita un rol y conserva los demás (nunca el último). */
  @Post('members/:membershipId/roles/:roleCode/revoke')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60 * 1000 } })
  revokeRole(
    @id('clinicId') clinicId: number,
    @id('membershipId') membershipId: number,
    @Param(
      'roleCode',
      new ParseEnumPipe(INVITABLE_ROLE_CODES, {
        errorHttpStatusCode: HttpStatus.BAD_REQUEST,
      }),
    )
    roleCode: string,
    @CurrentUser() user: { id: number },
  ) {
    return this.members.revokeRole(clinicId, membershipId, roleCode, user.id);
  }
}

/** OD-006 INV-2 — vista previa y aceptación públicas (sesión opcional). */
@Controller('auth/invitations')
export class PublicInvitationsController {
  constructor(private readonly invitations: ClinicInvitationsService) {}

  @Post('preview')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60 * 1000 } })
  preview(@Body() dto: InvitationTokenDto) {
    return this.invitations.preview(dto.token);
  }

  @Post('accept')
  @HttpCode(HttpStatus.OK)
  @UseGuards(OptionalJwtAuthGuard)
  @Throttle({ default: { limit: 10, ttl: 60 * 1000 } })
  accept(
    @Body() dto: AcceptInvitationDto,
    @CurrentUser() user: { id: number } | null,
  ) {
    if (
      dto.password !== undefined &&
      dto.password !== dto.password_confirmation
    )
      throw new BadRequestException(
        'La confirmación de la contraseña no coincide.',
      );
    return this.invitations.accept(dto.token, dto.password, user?.id ?? null);
  }
}
