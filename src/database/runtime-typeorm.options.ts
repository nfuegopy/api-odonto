import type { TypeOrmModuleOptions } from '@nestjs/typeorm';
import {
  resolveMysqlPoolExtraOptions,
  resolveMysqlSslOption,
} from './mysql-connection.options';
import { createUtcMysqlDriver } from './utc-mysql-driver';

/**
 * Opciones de la conexión runtime usada por AppModule (TypeOrmModule.forRoot).
 * Incluye:
 * - driver con sesión UTC por conexión (`SET SESSION time_zone = '+00:00'`, F1)
 * - TLS verificado obligatorio para hosts remotos (`DB_SSL=true`)
 * - pool conservador e `idleTimeout` menor al `wait_timeout=20s` de Hostinger
 */
export function buildRuntimeTypeOrmOptions(
  env: NodeJS.ProcessEnv = process.env,
): TypeOrmModuleOptions {
  const ssl = resolveMysqlSslOption(env);
  const extra = resolveMysqlPoolExtraOptions(env);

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
    ...(ssl ? { ssl } : {}),
    extra,
    autoLoadEntities: true,
    synchronize: false,
    migrationsRun: false,
  };
}
