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
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PlatformAdminGuard } from '../identidad/guards/platform-admin.guard';
import { SaveClinicRoleDto } from './dto/platform-role.dto';
import { PlatformRolesService } from './platform-roles.service';

/**
 * Roles de clínica: alta y edición (solo platform_admin activo). Sin borrado.
 * 401 sin JWT · 403 sin platform_admin · 400 validación · 404 rol inexistente ·
 * 409 nombre repetido o rol reservado.
 */
@Controller('platform/roles')
@UseGuards(JwtAuthGuard, PlatformAdminGuard)
export class PlatformRolesController {
  constructor(private readonly roles: PlatformRolesService) {}

  @Get()
  list() {
    return this.roles.catalog();
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: 20, ttl: 60 * 1000 } })
  create(@Body() dto: SaveClinicRoleDto, @CurrentUser() user: { id: number }) {
    return this.roles.create(dto, user.id);
  }

  @Patch(':id')
  @Throttle({ default: { limit: 30, ttl: 60 * 1000 } })
  update(
    @Param(
      'id',
      new ParseIntPipe({ errorHttpStatusCode: HttpStatus.BAD_REQUEST }),
    )
    id: number,
    @Body() dto: SaveClinicRoleDto,
    @CurrentUser() user: { id: number },
  ) {
    return this.roles.update(id, dto, user.id);
  }
}
