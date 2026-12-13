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
import { CiudadService } from './ciudad.service';
import { CreateCiudadDto } from './dto/create-ciudad.dto';
import { UpdateCiudadDto } from './dto/update-ciudad.dto';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { PlatformAdminGuard } from 'src/identidad/guards/platform-admin.guard';

@Controller('ciudad')
@UseGuards(JwtAuthGuard)
export class CiudadController {
  constructor(private readonly ciudadService: CiudadService) {}

  @Post()
  @UseGuards(PlatformAdminGuard)
  create(@Body() createCiudadDto: CreateCiudadDto) {
    return this.ciudadService.create(createCiudadDto);
  }

  @Post('masivo')
  @UseGuards(PlatformAdminGuard)
  createMasivo(@Body() createCiudadDtos: CreateCiudadDto[]) {
    return this.ciudadService.createMasivo(createCiudadDtos);
  }

  @Get()
  findAll(@Query('nombre') nombre?: string) {
    return this.ciudadService.findAll(nombre);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.ciudadService.findOne(+id);
  }

  @Patch(':id')
  @UseGuards(PlatformAdminGuard)
  update(@Param('id') id: string, @Body() updateCiudadDto: UpdateCiudadDto) {
    return this.ciudadService.update(+id, updateCiudadDto);
  }

  @Delete(':id')
  @UseGuards(PlatformAdminGuard)
  remove(@Param('id') id: string) {
    return this.ciudadService.remove(+id);
  }
}
