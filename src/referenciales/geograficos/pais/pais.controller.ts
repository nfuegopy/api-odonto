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
import { PaisService } from './pais.service';
import { CreatePaisDto } from './dto/create-pais.dto';
import { UpdatePaisDto } from './dto/update-pais.dto';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { PlatformAdminGuard } from 'src/identidad/guards/platform-admin.guard';

@Controller('pais')
@UseGuards(JwtAuthGuard)
export class PaisController {
  constructor(private readonly paisService: PaisService) {}

  // POST /pais
  @Post()
  @UseGuards(PlatformAdminGuard)
  create(@Body() createPaisDto: CreatePaisDto) {
    return this.paisService.create(createPaisDto);
  }

  // POST /pais/masivo
  @Post('masivo')
  @UseGuards(PlatformAdminGuard)
  createMasivo(@Body() createPaisDtos: CreatePaisDto[]) {
    return this.paisService.createMasivo(createPaisDtos);
  }

  // GET /pais  o  GET /pais?nombre=Para
  @Get()
  findAll(@Query('nombre') nombre?: string) {
    // @Query('nombre') captura el parámetro de la URL (ej: ?nombre=valor)
    return this.paisService.findAll(nombre);
  }

  // GET /pais/:id
  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.paisService.findOne(+id); // el '+' convierte el string a número
  }

  // PATCH /pais/:id
  @Patch(':id')
  @UseGuards(PlatformAdminGuard)
  update(@Param('id') id: string, @Body() updatePaisDto: UpdatePaisDto) {
    return this.paisService.update(+id, updatePaisDto);
  }

  // DELETE /pais/:id
  @Delete(':id')
  @UseGuards(PlatformAdminGuard)
  remove(@Param('id') id: string) {
    return this.paisService.remove(+id);
  }
}
