/* eslint-disable prettier/prettier */

import { Module } from '@nestjs/common';
import { PersonasService } from './personas.service';
import { PersonasController } from './personas.controller';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UserPlatformRole } from '../../identidad/entities/user-platform-role.entity';
import { PlatformAdminGuard } from '../../identidad/guards/platform-admin.guard';
import { PersonasAccessGuard } from './personas-access.guard';
import { Persona } from './entities/persona.entity';
import { PersonaDocumento } from '../persona-documentos/entities/persona-documento.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([Persona, PersonaDocumento, UserPlatformRole]),
  ],
  controllers: [PersonasController],
  providers: [PersonasService, PlatformAdminGuard, PersonasAccessGuard],
  exports: [PersonasService],
})
export class PersonasModule {}
