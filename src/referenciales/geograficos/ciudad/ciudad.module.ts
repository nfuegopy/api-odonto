/* eslint-disable prettier/prettier */

import { Module } from '@nestjs/common';
import { CiudadService } from './ciudad.service';
import { CiudadController } from './ciudad.controller';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Ciudad } from './entities/ciudad.entity';
import { OrganizacionModule } from 'src/organizacion/organizacion.module';

@Module({
  imports: [TypeOrmModule.forFeature([Ciudad]), OrganizacionModule],
  controllers: [CiudadController],
  providers: [CiudadService],
})
export class CiudadModule {}
