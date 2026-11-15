import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * OD-006-G02a — Sección 1 (parcial) de la migración 01: geografía legacy
 * (`paises` -> `departamentos` -> `ciudades`).
 *
 * Alcance estricto G02a:
 * - Reproduce fielmente las columnas, tipos (`int unsigned`, `varchar(100)`),
 *   nulabilidad (`NOT NULL`), `UNIQUE(nombre)` en `paises` y FKs `RESTRICT`
 *   de las entidades legacy actuales `Pais`, `Departamento` y `Ciudad`.
 * - No incluye `codigo_aplicacion`, `codigo_oficial` ni `tipo` (`department`/`capital`),
 *   los cuales corresponden a la migración 02 (`1800000000002-AccountAndGeographicKeys`).
 * - Sección incompleta de la migración 01: las tablas de identidad/documentos/roles/usuarios/tokens
 *   pendientes corresponden a las unidades posteriores G02b y G02c.
 */
export class IdentityLegacyBaseline1800000000001 implements MigrationInterface {
  public readonly name = 'IdentityLegacyBaseline1800000000001';

  public static readonly SECTION_STATUS =
    'PARTIAL_G02A_GEOGRAPHY_ONLY' as const;

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      [
        'CREATE TABLE `paises` (',
        '  `id` int unsigned NOT NULL AUTO_INCREMENT,',
        '  `nombre` varchar(100) NOT NULL,',
        '  PRIMARY KEY (`id`),',
        '  UNIQUE KEY `uq_paises_nombre` (`nombre`)',
        ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
      ].join('\n'),
    );

    await queryRunner.query(
      [
        'CREATE TABLE `departamentos` (',
        '  `id` int unsigned NOT NULL AUTO_INCREMENT,',
        '  `nombre` varchar(100) NOT NULL,',
        '  `pais_id` int unsigned NOT NULL,',
        '  PRIMARY KEY (`id`),',
        '  KEY `idx_departamentos_pais_id` (`pais_id`),',
        '  CONSTRAINT `fk_departamentos_pais_id` FOREIGN KEY (`pais_id`) REFERENCES `paises` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT',
        ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
      ].join('\n'),
    );

    await queryRunner.query(
      [
        'CREATE TABLE `ciudades` (',
        '  `id` int unsigned NOT NULL AUTO_INCREMENT,',
        '  `nombre` varchar(100) NOT NULL,',
        '  `departamento_id` int unsigned NOT NULL,',
        '  PRIMARY KEY (`id`),',
        '  KEY `idx_ciudades_departamento_id` (`departamento_id`),',
        '  CONSTRAINT `fk_ciudades_departamento_id` FOREIGN KEY (`departamento_id`) REFERENCES `departamentos` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT',
        ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
      ].join('\n'),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE `ciudades`');
    await queryRunner.query('DROP TABLE `departamentos`');
    await queryRunner.query('DROP TABLE `paises`');
  }
}
