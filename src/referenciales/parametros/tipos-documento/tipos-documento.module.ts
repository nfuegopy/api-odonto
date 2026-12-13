/* eslint-disable prettier/prettier */

import { Module } from '@nestjs/common';
import { TiposDocumentoService } from './tipos-documento.service';
import { TiposDocumentoController } from './tipos-documento.controller';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TipoDocumento } from './entities/tipos-documento.entity';
import { OrganizacionModule } from 'src/organizacion/organizacion.module';

@Module({
  imports: [TypeOrmModule.forFeature([TipoDocumento]), OrganizacionModule],
  controllers: [TiposDocumentoController],
  providers: [TiposDocumentoService],
})
export class TiposDocumentoModule {}
