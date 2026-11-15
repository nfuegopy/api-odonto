import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * OD-006-G02a+b+c — Migración 01 completa en código (baseline legacy intermedia):
 * `paises` -> `departamentos` -> `ciudades` -> `tipos_documento` -> `personas`
 * -> `persona_documentos` -> `roles` -> `usuarios` -> `refresh_tokens` -> `password_reset_tokens`.
 *
 * Alcance y notas de fidelidad legacy:
 * - Preserva intactos los bloques G02a y G02b ya aceptados.
 * - Añade en G02c `roles`, `usuarios`, `refresh_tokens` y `password_reset_tokens`
 *   fieles a las entidades legacy actuales (`Role`, `Usuario`, `RefreshToken`, `PasswordResetToken`).
 * - Nombres de constraints `UQ_*` y `FK_*` en las cuatro tablas G02c corresponden a
 *   `DefaultNamingStrategy` de TypeORM; los índices secundarios de soporte FK se nombran
 *   explícitamente (`idx_*`) y se distinguen de la metadata de constraints.
 * - En `refresh_tokens` y `password_reset_tokens`, `@CreateDateColumn({ type: 'timestamp' })`
 *   produce `timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)` según `ColumnMetadata`/`MysqlDriver`.
 * - Estado intermedio 01: `rol_id` requerido, `activo` default `1` sin CHECK de `account_status`,
 *   y tokens con columna `token varchar(64)` vacía; las adaptaciones de estado/geografía y
 *   hashes (`token_hash binary(32)` + `RESTRICT`) pertenecen a las migraciones 02–08.
 * - Código aún no ejecutado contra MySQL (`OD-006-DB1` pendiente) y registro ejecutable sigue `INCOMPLETE`.
 */
export class IdentityLegacyBaseline1800000000001 implements MigrationInterface {
  public readonly name = 'IdentityLegacyBaseline1800000000001';

  public static readonly SECTION_STATUS =
    'COMPLETE_MIGRATION_01_LEGACY_INTERMEDIATE_CODE_ONLY' as const;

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

    await queryRunner.query(
      [
        'CREATE TABLE `roles` (',
        '  `id` int unsigned NOT NULL AUTO_INCREMENT,',
        '  `nombre` varchar(50) NOT NULL,',
        '  `descripcion` text NULL,',
        '  PRIMARY KEY (`id`),',
        '  UNIQUE KEY `UQ_a5be7aa67e759e347b1c6464e10` (`nombre`)',
        ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
      ].join('\n'),
    );

    await queryRunner.query(
      [
        'CREATE TABLE `usuarios` (',
        '  `id` int unsigned NOT NULL AUTO_INCREMENT,',
        '  `email` varchar(255) NOT NULL,',
        '  `password` varchar(255) NOT NULL,',
        '  `persona_id` int unsigned NOT NULL,',
        '  `rol_id` int unsigned NOT NULL,',
        '  `fecha_creacion` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,',
        '  `activo` tinyint NOT NULL DEFAULT 1,',
        "  `es_temporal` tinyint NOT NULL DEFAULT 0 COMMENT 'Indica si el usuario fue creado automáticamente durante una cotización rápida',",
        '  PRIMARY KEY (`id`),',
        '  UNIQUE KEY `UQ_446adfc18b35418aac32ae0b7b5` (`email`),',
        '  KEY `idx_usuarios_persona_id` (`persona_id`),',
        '  KEY `idx_usuarios_rol_id` (`rol_id`),',
        '  CONSTRAINT `FK_899199fd151861c079720cc508f` FOREIGN KEY (`persona_id`) REFERENCES `personas` (`id`) ON DELETE NO ACTION ON UPDATE NO ACTION,',
        '  CONSTRAINT `FK_9e519760a660751f4fa21453d3e` FOREIGN KEY (`rol_id`) REFERENCES `roles` (`id`) ON DELETE NO ACTION ON UPDATE NO ACTION',
        ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
      ].join('\n'),
    );

    await queryRunner.query(
      [
        'CREATE TABLE `refresh_tokens` (',
        '  `id` int unsigned NOT NULL AUTO_INCREMENT,',
        '  `usuario_id` int unsigned NOT NULL,',
        '  `token` varchar(64) NOT NULL,',
        '  `expira_en` timestamp NOT NULL,',
        '  `revocado` tinyint NOT NULL DEFAULT 0,',
        '  `created_at` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),',
        '  PRIMARY KEY (`id`),',
        '  UNIQUE KEY `UQ_4542dd2f38a61354a040ba9fd57` (`token`),',
        '  KEY `idx_refresh_tokens_usuario_id` (`usuario_id`),',
        '  CONSTRAINT `FK_c8349fdadc1bc791125bdd8c855` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE ON UPDATE NO ACTION',
        ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
      ].join('\n'),
    );

    await queryRunner.query(
      [
        'CREATE TABLE `password_reset_tokens` (',
        '  `id` int unsigned NOT NULL AUTO_INCREMENT,',
        '  `usuario_id` int unsigned NOT NULL,',
        '  `token` varchar(64) NOT NULL,',
        '  `expira_en` timestamp NOT NULL,',
        '  `usado` tinyint NOT NULL DEFAULT 0,',
        '  `created_at` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),',
        '  PRIMARY KEY (`id`),',
        '  UNIQUE KEY `UQ_ab673f0e63eac966762155508ee` (`token`),',
        '  KEY `idx_password_reset_tokens_usuario_id` (`usuario_id`),',
        '  CONSTRAINT `FK_115e409c8f4f906792458ca4e81` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE ON UPDATE NO ACTION',
        ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
      ].join('\n'),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE `password_reset_tokens`');
    await queryRunner.query('DROP TABLE `refresh_tokens`');
    await queryRunner.query('DROP TABLE `usuarios`');
    await queryRunner.query('DROP TABLE `roles`');
    await queryRunner.query('DROP TABLE `persona_documentos`');
    await queryRunner.query('DROP TABLE `personas`');
    await queryRunner.query('DROP TABLE `tipos_documento`');
    await queryRunner.query('DROP TABLE `ciudades`');
    await queryRunner.query('DROP TABLE `departamentos`');
    await queryRunner.query('DROP TABLE `paises`');
  }
}
