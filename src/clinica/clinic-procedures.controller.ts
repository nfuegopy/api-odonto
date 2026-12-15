import { DentistryGuard } from './dentistry.guard';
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
import { ClinicProceduresService } from './clinic-procedures.service';
import {
  ClinicProcedureStatusDto,
  CreateClinicProcedureDto,
  UpdateClinicProcedureDto,
  UpsertGlobalProcedureOverrideDto,
} from './dto/clinic-procedures.dto';

const id = (name: string) =>
  Param(
    name,
    new ParseIntPipe({ errorHttpStatusCode: HttpStatus.BAD_REQUEST }),
  );
type User = { id: number };
type Ctx = ClinicContext;

/**
 * Catálogo de procedimientos efectivos y propios por clínica.
 * `clinic_id` sale SIEMPRE del contexto validado (`ClinicContextGuard`), nunca del body/query.
 */
@Controller('clinic/procedures')
@UseGuards(JwtAuthGuard, ClinicContextGuard, DentistryGuard)
@UseInterceptors(ClinicSchemaMissingInterceptor)
export class ClinicProceduresController {
  constructor(private readonly procedures: ClinicProceduresService) {}

  @Get()
  @RequireClinicPermission(P.catalogRead)
  async list(@CurrentClinic() ctx: Ctx) {
    const [procedimientos, hallazgos] = await Promise.all([
      this.procedures.listEffective(ctx.clinic_id),
      this.procedures.listFindingsForClinic(),
    ]);
    return { procedimientos, hallazgos };
  }

  @Put('global/:procedureId')
  @RequireClinicPermission(P.catalogWrite)
  overrideGlobal(
    @CurrentClinic() ctx: Ctx,
    @id('procedureId') procedureId: number,
    @Body() dto: UpsertGlobalProcedureOverrideDto,
    @CurrentUser() u: User,
  ) {
    return this.procedures.upsertGlobalOverride(
      ctx.clinic_id,
      procedureId,
      dto,
      u.id,
    );
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequireClinicPermission(P.catalogWrite)
  create(
    @CurrentClinic() ctx: Ctx,
    @Body() dto: CreateClinicProcedureDto,
    @CurrentUser() u: User,
  ) {
    return this.procedures.createCustom(ctx.clinic_id, dto, u.id);
  }

  @Patch(':id')
  @RequireClinicPermission(P.catalogWrite)
  update(
    @CurrentClinic() ctx: Ctx,
    @id('id') clinicProcedureId: number,
    @Body() dto: UpdateClinicProcedureDto,
    @CurrentUser() u: User,
  ) {
    return this.procedures.updateCustom(
      ctx.clinic_id,
      clinicProcedureId,
      dto,
      u.id,
    );
  }

  @Post(':id/status')
  @HttpCode(HttpStatus.OK)
  @RequireClinicPermission(P.catalogWrite)
  setStatus(
    @CurrentClinic() ctx: Ctx,
    @id('id') clinicProcedureId: number,
    @Body() dto: ClinicProcedureStatusDto,
    @CurrentUser() u: User,
  ) {
    return this.procedures.setStatus(
      ctx.clinic_id,
      clinicProcedureId,
      dto.active,
      u.id,
    );
  }
}
