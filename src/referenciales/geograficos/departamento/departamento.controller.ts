/* eslint-disable prettier/prettier */

import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  UseGuards,
} from '@nestjs/common';
import { DepartamentoService } from './departamento.service';
import { CreateDepartamentoDto } from './dto/create-departamento.dto';
import { UpdateDepartamentoDto } from './dto/update-departamento.dto';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { PlatformAdminGuard } from 'src/identidad/guards/platform-admin.guard';

@Controller('departamento')
@UseGuards(JwtAuthGuard)
export class DepartamentoController {
  constructor(private readonly departamentoService: DepartamentoService) {}

  @Post()
  @UseGuards(PlatformAdminGuard)
  create(@Body() createDepartamentoDto: CreateDepartamentoDto) {
    return this.departamentoService.create(createDepartamentoDto);
  }

  @Post('masivo')
  @UseGuards(PlatformAdminGuard)
  createMasivo(@Body() createDeptoDtos: CreateDepartamentoDto[]) {
    return this.departamentoService.createMasivo(createDeptoDtos);
  }

  @Get()
  findAll(@Query('nombre') nombre?: string) {
    return this.departamentoService.findAll(nombre);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.departamentoService.findOne(+id);
  }

  @Patch(':id')
  @UseGuards(PlatformAdminGuard)
  update(
    @Param('id') id: string,
    @Body() updateDepartamentoDto: UpdateDepartamentoDto,
  ) {
    return this.departamentoService.update(+id, updateDepartamentoDto);
  }

  @Delete(':id')
  @UseGuards(PlatformAdminGuard)
  remove(@Param('id') id: string) {
    return this.departamentoService.remove(+id);
  }
}
