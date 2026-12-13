/* eslint-disable prettier/prettier */

import { Module } from '@nestjs/common';
import { DepartamentoService } from './departamento.service';
import { DepartamentoController } from './departamento.controller';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Departamento } from './entities/departamento.entity';
import { OrganizacionModule } from 'src/organizacion/organizacion.module';

@Module({
  imports: [TypeOrmModule.forFeature([Departamento]), OrganizacionModule],
  controllers: [DepartamentoController],
  providers: [DepartamentoService],
})
export class DepartamentoModule {}
