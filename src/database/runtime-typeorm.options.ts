import type { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { createUtcMysqlDriver } from './utc-mysql-driver';

/**
 * Opciones de la conexión runtime usada por AppModule (TypeOrmModule.forRoot).
 * Mismos valores que antes de F1 más el driver con sesión UTC por conexión.
 * Sin migrationsRun/synchronize: la baseline sigue INCOMPLETE y la DataSource
 * de migraciones (`data-source.ts`) permanece cerrada.
 */
export function buildRuntimeTypeOrmOptions(
  env: NodeJS.ProcessEnv = process.env,
): TypeOrmModuleOptions {
  return {
    type: 'mysql',
    connectorPackage: 'mysql2',
    driver: createUtcMysqlDriver(),
    host: env.DB_HOST,
    port: parseInt(env.DB_PORT || '3306', 10),
    username: env.DB_USERNAME,
    password: env.DB_PASSWORD,
    database: env.DB_DATABASE,
    charset: 'utf8mb4',
    // Serialización/parseo de Date en UTC; la sesión la fija el driver (F1).
    timezone: 'Z',
    // DATE como 'AAAA-MM-DD' sin pasar por Date: TypeORM convierte un Date de una
    // columna `date` con la zona LOCAL del proceso, y en Paraguay (UTC-3) restaba un
    // día a cada fecha (detectado en V2 con fecha_nacimiento sobre MySQL real).
    dateStrings: ['DATE'],
    autoLoadEntities: true,
    synchronize: false,
    migrationsRun: false,
  };
}
