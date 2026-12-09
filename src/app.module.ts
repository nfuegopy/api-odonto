/* eslint-disable prettier/prettier */

import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { ScheduleModule } from '@nestjs/schedule';
import { APP_GUARD } from '@nestjs/core';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { buildRuntimeTypeOrmOptions } from './database/runtime-typeorm.options';

// Módulos Core / Transversales
import { AuthModule } from './auth/auth.module';
import { AutorizacionModule } from './common/autorizacion.module';
import { NotificationsModule } from './common/notifications/notifications.module';

// Gestión de Usuarios y Personas
import { UsuariosModule } from './gestion/usuarios/usuarios.module';
import { PersonasModule } from './gestion/personas/personas.module';
import { PersonaDocumentosModule } from './gestion/persona-documentos/persona-documentos.module';

// Geográficos
import { PaisModule } from './referenciales/geograficos/pais/pais.module';
import { DepartamentoModule } from './referenciales/geograficos/departamento/departamento.module';
import { CiudadModule } from './referenciales/geograficos/ciudad/ciudad.module';

// Parámetros del Sistema (Roles, Menús, Documentos)
import { RolesModule } from './referenciales/parametros/roles/roles.module';
import { MenuModule } from './referenciales/parametros/menu/menu.module';
import { GrupoMenuModule } from './referenciales/parametros/grupo-menu/grupo-menu.module';
import { MenuRolModule } from './referenciales/parametros/menu-rol/menu-rol.module';
import { TiposDocumentoModule } from './referenciales/parametros/tipos-documento/tipos-documento.module';
import { OrganizacionModule } from './organizacion/organizacion.module';
import { ClinicaModule } from './clinica/clinica.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),

    // Se evalúa después de ConfigModule.forRoot (orden del arreglo): lee .env cargado.
    // Sesión MySQL en UTC en cada conexión del pool (F1).
    TypeOrmModule.forRoot(buildRuntimeTypeOrmOptions()),

    // Rate limiting global: 100 req/min por IP
    // El endpoint /auth/login tiene límite propio de 5/min via @Throttle
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }]),

    // Scheduler para limpieza de tokens expirados (cron diario 3AM)
    ScheduleModule.forRoot(),

    AuthModule,
    AutorizacionModule,
    NotificationsModule,

    UsuariosModule,
    PersonasModule,
    PersonaDocumentosModule,

    PaisModule,
    DepartamentoModule,
    CiudadModule,

    RolesModule,
    MenuModule,
    GrupoMenuModule,
    MenuRolModule,
    TiposDocumentoModule,
    // OD-006 V1-3: plataforma → clínicas (requiere migraciones 04/05).
    OrganizacionModule,
    ClinicaModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    // Aplica ThrottlerGuard globalmente a todas las rutas
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule {}
