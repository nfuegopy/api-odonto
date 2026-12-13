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
import { PlatformAdminGuard } from '../identidad/guards/platform-admin.guard';
import { ClinicSchemaMissingInterceptor } from './schema-missing.interceptor';
import { PlatformClinicalCatalogsService } from './platform-clinical-catalogs.service';
import {
  CatalogActiveStatusDto,
  CreateFindingTypeDto,
  CreateProcedureDto,
  UpdateFindingTypeDto,
  UpdateProcedureDto,
} from './dto/clinical-catalogs-admin.dto';

const id = (name: string) =>
  Param(
    name,
    new ParseIntPipe({ errorHttpStatusCode: HttpStatus.BAD_REQUEST }),
  );
type User = { id: number };

/**
 * Administración global de catálogos clínicos (`dental_finding_types` y `procedure_catalog`).
 * Solo `platform_admin`; sin borrado físico.
 */
@Controller('platform/catalogs')
@UseGuards(JwtAuthGuard, PlatformAdminGuard)
@UseInterceptors(ClinicSchemaMissingInterceptor)
export class PlatformClinicalCatalogsController {
  constructor(private readonly catalogs: PlatformClinicalCatalogsService) {}

  @Get('findings')
  listFindings() {
    return this.catalogs.listFindings();
  }

  @Post('findings')
  @HttpCode(HttpStatus.CREATED)
  createFinding(@Body() dto: CreateFindingTypeDto, @CurrentUser() u: User) {
    return this.catalogs.createFinding(dto, u.id);
  }

  @Patch('findings/:id')
  updateFinding(
    @id('id') findingId: number,
    @Body() dto: UpdateFindingTypeDto,
    @CurrentUser() u: User,
  ) {
    return this.catalogs.updateFinding(findingId, dto, u.id);
  }

  @Post('findings/:id/status')
  @HttpCode(HttpStatus.OK)
  setFindingStatus(
    @id('id') findingId: number,
    @Body() dto: CatalogActiveStatusDto,
    @CurrentUser() u: User,
  ) {
    return this.catalogs.setFindingStatus(findingId, dto.active, u.id);
  }

  @Get('procedures')
  listProcedures() {
    return this.catalogs.listProcedures();
  }

  @Post('procedures')
  @HttpCode(HttpStatus.CREATED)
  createProcedure(@Body() dto: CreateProcedureDto, @CurrentUser() u: User) {
    return this.catalogs.createProcedure(dto, u.id);
  }

  @Patch('procedures/:id')
  updateProcedure(
    @id('id') procedureId: number,
    @Body() dto: UpdateProcedureDto,
    @CurrentUser() u: User,
  ) {
    return this.catalogs.updateProcedure(procedureId, dto, u.id);
  }

  @Post('procedures/:id/status')
  @HttpCode(HttpStatus.OK)
  setProcedureStatus(
    @id('id') procedureId: number,
    @Body() dto: CatalogActiveStatusDto,
    @CurrentUser() u: User,
  ) {
    return this.catalogs.setProcedureStatus(procedureId, dto.active, u.id);
  }
}
