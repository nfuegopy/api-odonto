import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PlatformAdminGuard } from '../identidad/guards/platform-admin.guard';
import {
  ClinicStatusDto,
  CreateClinicDto,
  ListClinicsQueryDto,
} from './dto/platform-clinic.dto';
import { PlatformClinicsService } from './platform-clinics.service';

/**
 * OD-006 V1-3 — Administración de clínicas (solo platform_admin activo).
 * 401 sin JWT válido · 403 sin platform_admin activo · 400 validación ·
 * 404 clínica inexistente · 409 código duplicado.
 */
@Controller('platform/clinics')
@UseGuards(JwtAuthGuard, PlatformAdminGuard)
export class PlatformClinicsController {
  constructor(private readonly service: PlatformClinicsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(@Body() dto: CreateClinicDto) {
    return this.service.create(dto);
  }

  @Get()
  list(@Query() query: ListClinicsQueryDto) {
    return this.service.list(query);
  }

  @Post(':id/status')
  @HttpCode(HttpStatus.OK)
  setStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ClinicStatusDto,
  ) {
    return this.service.setStatus(id, dto.status);
  }

  @Get(':id')
  findOne(
    @Param(
      'id',
      new ParseIntPipe({ errorHttpStatusCode: HttpStatus.BAD_REQUEST }),
    )
    id: number,
  ) {
    return this.service.findOne(id);
  }
}
