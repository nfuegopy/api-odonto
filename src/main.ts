/* eslint-disable prettier/prettier */

import { NestFactory } from '@nestjs/core';
import { Logger, ValidationPipe } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AppModule } from './app.module';
import {
  resolveSchemaCheckMode,
  verifySchemaReadiness,
} from './database/schema-readiness';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const logger = new Logger('Bootstrap');

  // D-02: verificación explícita del esquema antes de aceptar tráfico.
  const schemaMode = resolveSchemaCheckMode();
  if (schemaMode !== 'skip') {
    const ds = app.get(DataSource);
    const readiness = await verifySchemaReadiness(ds);
    if (!readiness.ok) {
      if (schemaMode === 'strict') {
        logger.error(readiness.message);
        await app.close();
        process.exit(1);
      }
      logger.warn(readiness.message);
    } else {
      logger.log(readiness.message);
    }
  }

  // CORS: orígenes permitidos desde variable de entorno.
  // En producción: CORS_ORIGIN=https://mifrontend.com
  // Múltiples orígenes: CORS_ORIGIN=https://app.com,https://admin.app.com
  const origenes = process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(',').map((o) => o.trim())
    : ['http://localhost:3000', 'http://localhost:4200'];

  app.enableCors({
    origin: origenes,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-API-KEY'],
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,             // Elimina propiedades que no están en el DTO
      forbidNonWhitelisted: true,  // Retorna 400 si llegan propiedades no declaradas
    }),
  );

  const port = process.env.PORT || 9031;
  await app.listen(port);
}
bootstrap();
