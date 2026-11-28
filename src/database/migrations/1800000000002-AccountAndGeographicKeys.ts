import type { MigrationInterface, QueryRunner } from 'typeorm';
import { GEOGRAPHIC_TABLES, assertEmptyGeographicTablesBeforeDdl, upGeographicKeys, downGeographicKeys } from './parts/geographic-keys.part';

/**
 * OD-006-G03a — Migración 02, cuenta y claves geograficas integradas.
 *
 * - `account_status` es la autoridad única (pending_email/active/suspended/disabled),
 *   default `pending_email`. `activo` queda como proyección con CHECK.
 * - `email_normalized` ASCII binario UNIQUE; `email_verified_at` datetime(6) nullable;
 *   `email_version`/`authz_version` int unsigned >= 1, default 1; `rol_id` nullable.
 * - Sin backfill, UPDATE ni verificación automática: up/down abortan si `usuarios`
 *   contiene filas, antes del primer DDL.
 * - CHECKs deterministas de la misma fila, NULL-safe, sin NOW/subqueries, y sin
 *   columnas con acciones referenciales.
 * - El bloque de claves geográficas (AGY, geographic-keys.part.ts) lo compone Codex
 *   al integrar: preflight conjunto, up cuenta→geografía, down inverso.
 *   Mientras tanto esta migración NO está completa ni registrada.
 * - Código no ejecutado contra MySQL (OD-006-DB1 pendiente).
 */
export const USUARIOS_EMPTY_PREFLIGHT_SQL =
  'SELECT COUNT(*) AS `total` FROM `usuarios`' as const;

export const ACCOUNT_UP_SQL: readonly string[] = Object.freeze([
  // 1. nulabilidad
  'ALTER TABLE `usuarios` MODIFY COLUMN `rol_id` int unsigned NULL',
  // 2. defaults
  'ALTER TABLE `usuarios` ALTER COLUMN `activo` SET DEFAULT 0',
  // 3. columnas
  [
    'ALTER TABLE `usuarios`',
    '  ADD COLUMN `email_normalized` varchar(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,',
    "  ADD COLUMN `account_status` varchar(20) NOT NULL DEFAULT 'pending_email',",
    '  ADD COLUMN `email_verified_at` datetime(6) NULL,',
    '  ADD COLUMN `email_version` int unsigned NOT NULL DEFAULT 1,',
    '  ADD COLUMN `authz_version` int unsigned NOT NULL DEFAULT 1',
  ].join('\n'),
  // 4. índices
  'ALTER TABLE `usuarios` ADD UNIQUE KEY `uq_usuarios_email_normalized` (`email_normalized`)',
  // 5. CHECKs
  [
    'ALTER TABLE `usuarios`',
    "  ADD CONSTRAINT `chk_usuarios_account_status` CHECK (`account_status` IN ('pending_email','active','suspended','disabled')),",
    "  ADD CONSTRAINT `chk_usuarios_activo_proyeccion` CHECK (`activo` IN (0,1) AND `activo` = (`account_status` = 'active')),",
    "  ADD CONSTRAINT `chk_usuarios_verificacion_estado` CHECK ((`account_status` = 'active' AND `email_verified_at` IS NOT NULL) OR (`account_status` = 'pending_email' AND `email_verified_at` IS NULL) OR (`account_status` IN ('suspended','disabled'))),",
    '  ADD CONSTRAINT `chk_usuarios_versiones` CHECK (`email_version` >= 1 AND `authz_version` >= 1),',
    '  ADD CONSTRAINT `chk_usuarios_email_normalized` CHECK (CHAR_LENGTH(`email_normalized`) > 0 AND `email_normalized` = LOWER(TRIM(`email_normalized`)))',
  ].join('\n'),
]);

export const ACCOUNT_DOWN_SQL: readonly string[] = Object.freeze([
  // 5. CHECKs
  [
    'ALTER TABLE `usuarios`',
    '  DROP CHECK `chk_usuarios_email_normalized`,',
    '  DROP CHECK `chk_usuarios_versiones`,',
    '  DROP CHECK `chk_usuarios_verificacion_estado`,',
    '  DROP CHECK `chk_usuarios_activo_proyeccion`,',
    '  DROP CHECK `chk_usuarios_account_status`',
  ].join('\n'),
  // 4. índices
  'ALTER TABLE `usuarios` DROP INDEX `uq_usuarios_email_normalized`',
  // 3. columnas
  [
    'ALTER TABLE `usuarios`',
    '  DROP COLUMN `authz_version`,',
    '  DROP COLUMN `email_version`,',
    '  DROP COLUMN `email_verified_at`,',
    '  DROP COLUMN `account_status`,',
    '  DROP COLUMN `email_normalized`',
  ].join('\n'),
  // 2. defaults (valor legacy de 01)
  'ALTER TABLE `usuarios` ALTER COLUMN `activo` SET DEFAULT 1',
  // 1. nulabilidad (valor legacy de 01)
  'ALTER TABLE `usuarios` MODIFY COLUMN `rol_id` int unsigned NOT NULL',
]);

function extractSingleCount(result: unknown): number | null {
  if (!Array.isArray(result) || result.length !== 1) {
    return null;
  }
  const row: unknown = result[0];
  if (typeof row !== 'object' || row === null) {
    return null;
  }
  const raw = (row as Record<string, unknown>).total;
  if (typeof raw === 'number' && Number.isInteger(raw)) {
    return raw;
  }
  if (typeof raw === 'string' && /^\d+$/.test(raw)) {
    return Number(raw);
  }
  return null;
}

export async function assertUsuariosVacia(
  queryRunner: QueryRunner,
  fase: 'up' | 'down',
): Promise<void> {
  const total = extractSingleCount(
    await queryRunner.query(USUARIOS_EMPTY_PREFLIGHT_SQL),
  );
  if (total !== 0) {
    throw new Error(
      `Migración 1800000000002 (${fase}) abortada antes de DDL: la tabla usuarios no está vacía o el preflight es ilegible. No se hace backfill, UPDATE ni destrucción de filas.`,
    );
  }
}

export class AccountAndGeographicKeys1800000000002
  implements MigrationInterface
{
  public readonly name = 'AccountAndGeographicKeys1800000000002';

  public static readonly SECTION_STATUS =
    'ACCOUNT_AND_GEOGRAPHY_COMPOSED' as const;

  public async up(queryRunner: QueryRunner): Promise<void> {
    await assertUsuariosVacia(queryRunner, 'up');
    await assertEmptyGeographicTablesBeforeDdl(queryRunner, 'up', GEOGRAPHIC_TABLES);
    for (const sql of ACCOUNT_UP_SQL) {
      await queryRunner.query(sql);
    }
    await upGeographicKeys(queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await assertUsuariosVacia(queryRunner, 'down');
    await assertEmptyGeographicTablesBeforeDdl(queryRunner, 'down', GEOGRAPHIC_TABLES);
    await downGeographicKeys(queryRunner);
    for (const sql of ACCOUNT_DOWN_SQL) {
      await queryRunner.query(sql);
    }
  }
}
