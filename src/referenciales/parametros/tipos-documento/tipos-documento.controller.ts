/* eslint-disable prettier/prettier */

import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  UseGuards,
} from '@nestjs/common';
import { TiposDocumentoService } from './tipos-documento.service';
import { CreateTipoDocumentoDto } from './dto/create-tipos-documento.dto';
import { UpdateTipoDocumentoDto } from './dto/update-tipos-documento.dto';
import { JwtAuthGuard } from '../../../auth/guards/jwt-auth.guard';
import { PlatformAdminGuard } from '../../../identidad/guards/platform-admin.guard';

@Controller('tipos-documento')
@UseGuards(JwtAuthGuard)
export class TiposDocumentoController {
  constructor(private readonly tiposDocumentoService: TiposDocumentoService) {}

  @Post()
  @UseGuards(PlatformAdminGuard)
  create(@Body() createTipoDocumentoDto: CreateTipoDocumentoDto) {
    return this.tiposDocumentoService.create(createTipoDocumentoDto);
  }

  @Get()
  findAll() {
    return this.tiposDocumentoService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.tiposDocumentoService.findOne(+id);
  }

  @Patch(':id')
  @UseGuards(PlatformAdminGuard)
  update(
    @Param('id') id: string,
    @Body() updateTipoDocumentoDto: UpdateTipoDocumentoDto,
  ) {
    return this.tiposDocumentoService.update(+id, updateTipoDocumentoDto);
  }

  @Delete(':id')
  @UseGuards(PlatformAdminGuard)
  remove(@Param('id') id: string) {
    return this.tiposDocumentoService.remove(+id);
  }
}
