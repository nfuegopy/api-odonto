import { DentistryGuard } from './dentistry.guard';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Put,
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
import { CLINIC_PERMISSIONS as P } from './clinica.controller';
import { OdontogramService } from './odontogram.service';
import type { ClinicalActor } from './clinical-records.service';
import {
  AddFindingDto,
  CorrectFindingDto,
  DentitionDto,
} from './dto/odontogram.dto';

const id = (name: string) =>
  Param(
    name,
    new ParseIntPipe({ errorHttpStatusCode: HttpStatus.BAD_REQUEST }),
  );
type User = { id: number };
export const actorOf = (ctx: ClinicContext, u: User): ClinicalActor => ({
  userId: u.id,
  membershipId: ctx.membership_id,
});

/**
 * V5 — Odontograma (dato clínico N5): clinic.records.read / .write. clinic_id sale
 * siempre del contexto; recurso de otra clínica → 404. Historial append-only.
 */
@Controller('clinic')
@UseGuards(JwtAuthGuard, ClinicContextGuard, DentistryGuard)
@UseInterceptors(ClinicSchemaMissingInterceptor)
export class ClinicOdontogramController {
  constructor(private readonly odontogram: OdontogramService) {}

  @Get('patients/:id/odontogram')
  @RequireClinicPermission(P.recordsRead)
  view(
    @CurrentClinic() ctx: ClinicContext,
    @id('id') pacienteId: number,
    @CurrentUser() u: User,
  ) {
    return this.odontogram.view(ctx.clinic_id, pacienteId, actorOf(ctx, u));
  }

  @Put('patients/:id/odontogram/dentition')
  @RequireClinicPermission(P.recordsWrite)
  dentition(
    @CurrentClinic() ctx: ClinicContext,
    @id('id') pacienteId: number,
    @Body() dto: DentitionDto,
    @CurrentUser() u: User,
  ) {
    return this.odontogram.setDentition(
      ctx.clinic_id,
      pacienteId,
      dto.denticion,
      actorOf(ctx, u),
    );
  }

  @Post('patients/:id/odontogram/findings')
  @HttpCode(HttpStatus.CREATED)
  @RequireClinicPermission(P.recordsWrite)
  addFinding(
    @CurrentClinic() ctx: ClinicContext,
    @id('id') pacienteId: number,
    @Body() dto: AddFindingDto,
    @CurrentUser() u: User,
  ) {
    return this.odontogram.addFinding(
      ctx.clinic_id,
      pacienteId,
      dto,
      actorOf(ctx, u),
    );
  }

  @Post('odontogram/findings/:id/correct')
  @HttpCode(HttpStatus.OK)
  @RequireClinicPermission(P.recordsWrite)
  correct(
    @CurrentClinic() ctx: ClinicContext,
    @id('id') registroId: number,
    @Body() dto: CorrectFindingDto,
    @CurrentUser() u: User,
  ) {
    return this.odontogram.correct(
      ctx.clinic_id,
      registroId,
      dto.motivo,
      actorOf(ctx, u),
    );
  }
}
