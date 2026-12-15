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
import { TreatmentsService } from './treatments.service';
import { actorOf } from './odontogram.controller';
import {
  AddPlanItemDto,
  ItemPriceDto,
  CompleteItemDto,
  CreateDiagnosisDto,
  CreatePlanDto,
  DecidePlanDto,
  DiagnosisStatusDto,
  ItemStatusDto,
  RequiredReasonDto,
  UpdatePlanDto,
} from './dto/treatments.dto';

const id = (name: string) =>
  Param(
    name,
    new ParseIntPipe({ errorHttpStatusCode: HttpStatus.BAD_REQUEST }),
  );
type User = { id: number };
type Ctx = ClinicContext;

/**
 * V6 — Diagnósticos, planes de tratamiento, presupuesto (PYG, no es facturación) y
 * seguimiento de procedimientos. Dato clínico: clinic.records.read / .write.
 */
@Controller('clinic')
@UseGuards(JwtAuthGuard, ClinicContextGuard, DentistryGuard)
@UseInterceptors(ClinicSchemaMissingInterceptor)
export class ClinicTreatmentsController {
  constructor(private readonly treatments: TreatmentsService) {}

  @Get('treatments/catalog')
  @RequireClinicPermission(P.recordsRead)
  catalog(@CurrentClinic() ctx: ClinicContext) {
    return this.treatments.catalog(ctx.clinic_id);
  }

  @Get('patients/:id/treatments')
  @RequireClinicPermission(P.recordsRead)
  overview(
    @CurrentClinic() ctx: Ctx,
    @id('id') pacienteId: number,
    @CurrentUser() u: User,
  ) {
    return this.treatments.overview(ctx.clinic_id, pacienteId, actorOf(ctx, u));
  }

  @Post('patients/:id/diagnoses')
  @HttpCode(HttpStatus.CREATED)
  @RequireClinicPermission(P.recordsWrite)
  async createDiagnosis(
    @CurrentClinic() ctx: Ctx,
    @id('id') pacienteId: number,
    @Body() dto: CreateDiagnosisDto,
    @CurrentUser() u: User,
  ) {
    return {
      id: await this.treatments.createDiagnosis(
        ctx.clinic_id,
        pacienteId,
        dto,
        actorOf(ctx, u),
      ),
    };
  }

  @Post('diagnoses/:id/status')
  @HttpCode(HttpStatus.OK)
  @RequireClinicPermission(P.recordsWrite)
  async diagnosisStatus(
    @CurrentClinic() ctx: Ctx,
    @id('id') diagId: number,
    @Body() dto: DiagnosisStatusDto,
    @CurrentUser() u: User,
  ) {
    await this.treatments.setDiagnosisStatus(
      ctx.clinic_id,
      diagId,
      dto.status,
      dto.motivo ?? null,
      actorOf(ctx, u),
    );
    return { ok: true };
  }

  @Post('patients/:id/treatment-plans')
  @HttpCode(HttpStatus.CREATED)
  @RequireClinicPermission(P.recordsWrite)
  async createPlan(
    @CurrentClinic() ctx: Ctx,
    @id('id') pacienteId: number,
    @Body() dto: CreatePlanDto,
    @CurrentUser() u: User,
  ) {
    return {
      id: await this.treatments.createPlan(
        ctx.clinic_id,
        pacienteId,
        dto,
        actorOf(ctx, u),
      ),
    };
  }

  @Patch('treatment-plans/:id')
  @RequireClinicPermission(P.recordsWrite)
  async updatePlan(
    @CurrentClinic() ctx: Ctx,
    @id('id') planId: number,
    @Body() dto: UpdatePlanDto,
    @CurrentUser() u: User,
  ) {
    await this.treatments.updatePlan(
      ctx.clinic_id,
      planId,
      dto,
      actorOf(ctx, u),
    );
    return { ok: true };
  }

  @Post('treatment-plans/:id/items')
  @HttpCode(HttpStatus.CREATED)
  @RequireClinicPermission(P.recordsWrite)
  async addItem(
    @CurrentClinic() ctx: Ctx,
    @id('id') planId: number,
    @Body() dto: AddPlanItemDto,
    @CurrentUser() u: User,
  ) {
    await this.treatments.addItem(ctx.clinic_id, planId, dto, actorOf(ctx, u));
    return { ok: true };
  }

  @Post('treatment-plans/:id/propose')
  @HttpCode(HttpStatus.OK)
  @RequireClinicPermission(P.recordsWrite)
  async propose(
    @CurrentClinic() ctx: Ctx,
    @id('id') planId: number,
    @CurrentUser() u: User,
  ) {
    await this.treatments.propose(ctx.clinic_id, planId, actorOf(ctx, u));
    return { ok: true };
  }

  @Post('treatment-plans/:id/decision')
  @HttpCode(HttpStatus.OK)
  @RequireClinicPermission(P.recordsWrite)
  async decide(
    @CurrentClinic() ctx: Ctx,
    @id('id') planId: number,
    @Body() dto: DecidePlanDto,
    @CurrentUser() u: User,
  ) {
    await this.treatments.decide(
      ctx.clinic_id,
      planId,
      dto.decision,
      dto.nota ?? null,
      actorOf(ctx, u),
    );
    return { ok: true };
  }

  @Post('treatment-plans/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequireClinicPermission(P.recordsWrite)
  async cancelPlan(
    @CurrentClinic() ctx: Ctx,
    @id('id') planId: number,
    @Body() dto: RequiredReasonDto,
    @CurrentUser() u: User,
  ) {
    await this.treatments.cancelPlan(
      ctx.clinic_id,
      planId,
      dto.motivo,
      actorOf(ctx, u),
    );
    return { ok: true };
  }

  @Post('plan-items/:id/price')
  @HttpCode(HttpStatus.OK)
  @RequireClinicPermission(P.recordsWrite)
  async changePrice(
    @CurrentClinic() ctx: Ctx,
    @id('id') itemId: number,
    @Body() dto: ItemPriceDto,
    @CurrentUser() u: User,
  ) {
    await this.treatments.changePrice(
      ctx.clinic_id,
      itemId,
      dto.precio_unitario,
      actorOf(ctx, u),
    );
    return { ok: true };
  }

  @Post('plan-items/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequireClinicPermission(P.recordsWrite)
  async cancelItem(
    @CurrentClinic() ctx: Ctx,
    @id('id') itemId: number,
    @Body() dto: RequiredReasonDto,
    @CurrentUser() u: User,
  ) {
    await this.treatments.cancelItem(
      ctx.clinic_id,
      itemId,
      dto.motivo,
      actorOf(ctx, u),
    );
    return { ok: true };
  }

  @Post('plan-items/:id/status')
  @HttpCode(HttpStatus.OK)
  @RequireClinicPermission(P.recordsWrite)
  async itemStatus(
    @CurrentClinic() ctx: Ctx,
    @id('id') itemId: number,
    @Body() dto: ItemStatusDto,
    @CurrentUser() u: User,
  ) {
    await this.treatments.setItemStatus(
      ctx.clinic_id,
      itemId,
      dto.status,
      dto.turno_id ?? null,
      actorOf(ctx, u),
    );
    return { ok: true };
  }

  @Post('plan-items/:id/complete')
  @HttpCode(HttpStatus.OK)
  @RequireClinicPermission(P.recordsWrite)
  async complete(
    @CurrentClinic() ctx: Ctx,
    @id('id') itemId: number,
    @Body() dto: CompleteItemDto,
    @CurrentUser() u: User,
  ) {
    await this.treatments.completeItem(
      ctx.clinic_id,
      itemId,
      dto,
      actorOf(ctx, u),
    );
    return { ok: true };
  }
}
