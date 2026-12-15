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
import { RequireClinicPermission } from '../organizacion/decorators/require-clinic-permission.decorator';
import {
  ClinicContextGuard,
  CurrentClinic,
} from '../organizacion/guards/clinic-context.guard';
import { CLINIC_PERMISSIONS as P } from './clinica.controller';
import { DentistryGuard } from './dentistry.guard';
import {
  CreatePeriodontogramDto,
  FinalizePeriodontogramDto,
  SavePeriodontogramDto,
  VoidPeriodontogramDto,
} from './dto/periodontogram.dto';
import { actorOf } from './odontogram.controller';
import { PeriodontogramService } from './periodontogram.service';
import { ClinicSchemaMissingInterceptor } from './schema-missing.interceptor';

const id = () =>
  Param(
    'id',
    new ParseIntPipe({ errorHttpStatusCode: HttpStatus.BAD_REQUEST }),
  );
type User = { id: number };

/**
 * Periodontograma: permisos propios (clinic.periodontogram.*) y área Odontología
 * habilitada. clinic_id sale siempre del contexto; recurso de otra clínica → 404.
 * No hay DELETE: una evaluación se anula con motivo.
 */
@Controller('clinic')
@UseGuards(JwtAuthGuard, ClinicContextGuard, DentistryGuard)
@UseInterceptors(ClinicSchemaMissingInterceptor)
export class ClinicPeriodontogramController {
  constructor(private readonly perio: PeriodontogramService) {}

  @Get('patients/:id/periodontograms')
  @RequireClinicPermission(P.periodontogramRead)
  list(
    @CurrentClinic() ctx: ClinicContext,
    @id() pacienteId: number,
    @CurrentUser() u: User,
  ) {
    return this.perio.list(ctx.clinic_id, pacienteId, actorOf(ctx, u));
  }

  @Post('patients/:id/periodontograms')
  @HttpCode(HttpStatus.CREATED)
  @RequireClinicPermission(P.periodontogramWrite)
  create(
    @CurrentClinic() ctx: ClinicContext,
    @id() pacienteId: number,
    @Body() dto: CreatePeriodontogramDto,
    @CurrentUser() u: User,
  ) {
    return this.perio.create(ctx.clinic_id, pacienteId, dto, actorOf(ctx, u));
  }

  @Get('periodontograms/:id')
  @RequireClinicPermission(P.periodontogramRead)
  view(
    @CurrentClinic() ctx: ClinicContext,
    @id() perioId: number,
    @CurrentUser() u: User,
  ) {
    return this.perio.view(ctx.clinic_id, perioId, actorOf(ctx, u));
  }

  @Put('periodontograms/:id')
  @RequireClinicPermission(P.periodontogramWrite)
  save(
    @CurrentClinic() ctx: ClinicContext,
    @id() perioId: number,
    @Body() dto: SavePeriodontogramDto,
    @CurrentUser() u: User,
  ) {
    return this.perio.save(ctx.clinic_id, perioId, dto, actorOf(ctx, u));
  }

  @Post('periodontograms/:id/finalize')
  @HttpCode(HttpStatus.OK)
  @RequireClinicPermission(P.periodontogramWrite)
  finalize(
    @CurrentClinic() ctx: ClinicContext,
    @id() perioId: number,
    @Body() dto: FinalizePeriodontogramDto,
    @CurrentUser() u: User,
  ) {
    return this.perio.finalize(
      ctx.clinic_id,
      perioId,
      dto.version,
      actorOf(ctx, u),
    );
  }

  @Post('periodontograms/:id/void')
  @HttpCode(HttpStatus.OK)
  @RequireClinicPermission(P.periodontogramWrite)
  void(
    @CurrentClinic() ctx: ClinicContext,
    @id() perioId: number,
    @Body() dto: VoidPeriodontogramDto,
    @CurrentUser() u: User,
  ) {
    return this.perio.void(ctx.clinic_id, perioId, dto.motivo, actorOf(ctx, u));
  }
}
