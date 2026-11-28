import type { QueryRunner } from 'typeorm';

export const GEOGRAPHIC_TABLES = Object.freeze([
  'paises',
  'departamentos',
  'ciudades',
] as const);

export type GeographicTableName = (typeof GEOGRAPHIC_TABLES)[number];

function extractRowCount(result: unknown): number | null {
  if (!Array.isArray(result) || result.length !== 1) {
    return null;
  }

  const row = result[0];
  if (typeof row !== 'object' || row === null) {
    return null;
  }

  const record = row as Record<string, unknown>;
  const raw =
    record.row_count ??
    record.count ??
    record['COUNT(*)'] ??
    Object.values(record)[0];

  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 0) {
    return raw;
  }

  if (typeof raw === 'string' && /^\d+$/.test(raw.trim())) {
    return Number.parseInt(raw.trim(), 10);
  }

  return null;
}

export async function assertEmptyGeographicTablesBeforeDdl(
  queryRunner: QueryRunner,
  direction: 'up' | 'down',
  tables: readonly GeographicTableName[],
): Promise<void> {
  for (const table of tables) {
    const result = await queryRunner.query(
      `SELECT COUNT(*) AS row_count FROM \`${table}\``,
    );
    const count = extractRowCount(result);

    if (count === null) {
      throw new Error(
        `Preflight inválido en geographic-keys.part (${direction}): no se pudo verificar vaciado de "${table}".`,
      );
    }

    if (count > 0) {
      throw new Error(
        `Preflight rechazado en geographic-keys.part (${direction}): la tabla "${table}" contiene ${count} fila(s). Prohibido aplicar ALTER o inventar códigos sobre filas existentes.`,
      );
    }
  }
}

export async function upGeographicKeys(
  queryRunner: QueryRunner,
): Promise<void> {
  await assertEmptyGeographicTablesBeforeDdl(queryRunner, 'up', [
    'paises',
    'departamentos',
    'ciudades',
  ]);

  await queryRunner.query(
    [
      'ALTER TABLE `paises`',
      '  ADD COLUMN `codigo_aplicacion` varchar(64) NOT NULL AFTER `nombre`,',
      '  ADD COLUMN `codigo_oficial` varchar(32) NULL DEFAULT NULL AFTER `codigo_aplicacion`,',
      '  ADD UNIQUE KEY `uq_paises_codigo_aplicacion` (`codigo_aplicacion`),',
      '  ADD UNIQUE KEY `uq_paises_codigo_oficial` (`codigo_oficial`)',
    ].join('\n'),
  );

  await queryRunner.query(
    [
      'ALTER TABLE `departamentos`',
      '  ADD COLUMN `codigo_aplicacion` varchar(64) NOT NULL AFTER `pais_id`,',
      '  ADD COLUMN `codigo_oficial` varchar(32) NULL DEFAULT NULL AFTER `codigo_aplicacion`,',
      "  ADD COLUMN `tipo` varchar(20) NOT NULL DEFAULT 'department' AFTER `codigo_oficial`,",
      '  ADD UNIQUE KEY `uq_departamentos_pais_codigo_aplicacion` (`pais_id`, `codigo_aplicacion`),',
      '  ADD UNIQUE KEY `uq_departamentos_pais_codigo_oficial` (`pais_id`, `codigo_oficial`),',
      "  ADD CONSTRAINT `chk_departamentos_tipo` CHECK (`tipo` IN ('department', 'capital'))",
    ].join('\n'),
  );

  await queryRunner.query(
    [
      'ALTER TABLE `ciudades`',
      '  ADD COLUMN `codigo_aplicacion` varchar(64) NOT NULL AFTER `departamento_id`,',
      '  ADD COLUMN `codigo_oficial` varchar(32) NULL DEFAULT NULL AFTER `codigo_aplicacion`,',
      '  ADD UNIQUE KEY `uq_ciudades_departamento_codigo_aplicacion` (`departamento_id`, `codigo_aplicacion`),',
      '  ADD UNIQUE KEY `uq_ciudades_departamento_codigo_oficial` (`departamento_id`, `codigo_oficial`)',
    ].join('\n'),
  );
}

export async function downGeographicKeys(
  queryRunner: QueryRunner,
): Promise<void> {
  await assertEmptyGeographicTablesBeforeDdl(queryRunner, 'down', [
    'ciudades',
    'departamentos',
    'paises',
  ]);

  await queryRunner.query(
    [
      'ALTER TABLE `ciudades`',
      '  DROP INDEX `uq_ciudades_departamento_codigo_oficial`,',
      '  DROP INDEX `uq_ciudades_departamento_codigo_aplicacion`,',
      '  DROP COLUMN `codigo_oficial`,',
      '  DROP COLUMN `codigo_aplicacion`',
    ].join('\n'),
  );

  await queryRunner.query(
    [
      'ALTER TABLE `departamentos`',
      '  DROP CHECK `chk_departamentos_tipo`,',
      '  DROP INDEX `uq_departamentos_pais_codigo_oficial`,',
      '  DROP INDEX `uq_departamentos_pais_codigo_aplicacion`,',
      '  DROP COLUMN `tipo`,',
      '  DROP COLUMN `codigo_oficial`,',
      '  DROP COLUMN `codigo_aplicacion`',
    ].join('\n'),
  );

  await queryRunner.query(
    [
      'ALTER TABLE `paises`',
      '  DROP INDEX `uq_paises_codigo_oficial`,',
      '  DROP INDEX `uq_paises_codigo_aplicacion`,',
      '  DROP COLUMN `codigo_oficial`,',
      '  DROP COLUMN `codigo_aplicacion`',
    ].join('\n'),
  );
}
