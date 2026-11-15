import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * OD-006-G02a+b — Sección parcial (G02a + G02b) de la migración 01:
 * geografía legacy (`paises` -> `departamentos` -> `ciudades`) y
 * documentos/personas (`tipos_documento` -> `personas` -> `persona_documentos`).
 *
 * Alcance estricto G02a+b:
 * - Preserva intacto el SQL aceptado en G02a para `paises`, `departamentos` y `ciudades`.
 * - Añade `tipos_documento`, `personas` y `persona_documentos` fieles a las entidades
 *   legacy actuales (`TipoDocumento`, `Persona`, `PersonaDocumento`).
 * - No incluye `codigo_aplicacion`, `codigo_oficial` ni `tipo` (`department`/`capital`),
 *   los cuales corresponden a la migración 02 (`1800000000002-AccountAndGeographicKeys`).
 * - Sección incompleta de la migración 01: las tablas `roles`, `usuarios`,
 *   `refresh_tokens` y `password_reset_tokens` quedan pendientes para G02c.
 */
export class IdentityLegacyBaseline1800000000001 implements MigrationInterface {
  public readonly name = 'IdentityLegacyBaseline1800000000001';

  public static readonly SECTION_STATUS =
    'PARTIAL_G02A_G02B_GEOGRAPHY_AND_PERSONS' as const;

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

    await queryRunner.query(
      [
        'CREATE TABLE `tipos_documento` (',
        '  `id` int unsigned NOT NULL AUTO_INCREMENT,',
        '  `nombre` varchar(100) NOT NULL,',
        '  `codigo` varchar(10) NOT NULL,',
        '  PRIMARY KEY (`id`),',
        '  UNIQUE KEY `uq_tipos_documento_nombre` (`nombre`),',
        '  UNIQUE KEY `uq_tipos_documento_codigo` (`codigo`)',
        ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
      ].join('\n'),
    );

    await queryRunner.query(
      [
        'CREATE TABLE `personas` (',
        '  `id` int unsigned NOT NULL AUTO_INCREMENT,',
        '  `nombre` varchar(100) NOT NULL,',
        '  `apellido` varchar(100) NOT NULL,',
        '  `telefono` varchar(20) NULL,',
        '  `direccion` varchar(255) NULL,',
        '  `ciudad_id` int unsigned NULL,',
        '  PRIMARY KEY (`id`),',
        '  KEY `idx_personas_ciudad_id` (`ciudad_id`),',
        '  CONSTRAINT `fk_personas_ciudad_id` FOREIGN KEY (`ciudad_id`) REFERENCES `ciudades` (`id`) ON DELETE SET NULL ON UPDATE RESTRICT',
        ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
      ].join('\n'),
    );

    await queryRunner.query(
      [
        'CREATE TABLE `persona_documentos` (',
        '  `id` int unsigned NOT NULL AUTO_INCREMENT,',
        '  `numero` varchar(50) NOT NULL,',
        '  `fecha_vencimiento` date NULL,',
        '  `persona_id` int unsigned NOT NULL,',
        '  `tipo_documento_id` int unsigned NOT NULL,',
        '  PRIMARY KEY (`id`),',
        '  KEY `idx_persona_documentos_persona_id` (`persona_id`),',
        '  KEY `idx_persona_documentos_tipo_documento_id` (`tipo_documento_id`),',
        '  CONSTRAINT `fk_persona_documentos_persona_id` FOREIGN KEY (`persona_id`) REFERENCES `personas` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT,',
        '  CONSTRAINT `fk_persona_documentos_tipo_documento_id` FOREIGN KEY (`tipo_documento_id`) REFERENCES `tipos_documento` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT',
        ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
      ].join('\n'),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE `persona_documentos`');
    await queryRunner.query('DROP TABLE `personas`');
    await queryRunner.query('DROP TABLE `tipos_documento`');
    await queryRunner.query('DROP TABLE `ciudades`');
    await queryRunner.query('DROP TABLE `departamentos`');
    await queryRunner.query('DROP TABLE `paises`');
  }
}
