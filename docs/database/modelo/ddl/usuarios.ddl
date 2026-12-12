-- Tabla: usuarios   Dominio: Identidad y autenticación   Multitenancy: Compartida
-- CAPTURA DE SOLO LECTURA de SHOW CREATE TABLE en odontologia_api_test (MySQL 8.0.40), 2026-12-12T11:29:05.010Z.
-- Es documentación, NO un script para ejecutar. La fuente de verdad es la migración IdentityLegacyBaseline1800000000001 (src/database/migrations/1800000000001-IdentityLegacyBaseline.ts); modificada por AccountAndGeographicKeys1800000000002.
-- Se omite AUTO_INCREMENT=<n> (contador de filas). Sin datos.

CREATE TABLE `usuarios` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `email` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `password` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `persona_id` int unsigned NOT NULL,
  `rol_id` int unsigned DEFAULT NULL,
  `fecha_creacion` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `activo` tinyint NOT NULL DEFAULT '0',
  `es_temporal` tinyint NOT NULL DEFAULT '0' COMMENT 'Indica si el usuario fue creado automáticamente durante una cotización rápida',
  `email_normalized` varchar(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `account_status` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'pending_email',
  `email_verified_at` datetime(6) DEFAULT NULL,
  `email_version` int unsigned NOT NULL DEFAULT '1',
  `authz_version` int unsigned NOT NULL DEFAULT '1',
  PRIMARY KEY (`id`),
  UNIQUE KEY `UQ_446adfc18b35418aac32ae0b7b5` (`email`),
  UNIQUE KEY `uq_usuarios_email_normalized` (`email_normalized`),
  KEY `idx_usuarios_persona_id` (`persona_id`),
  KEY `idx_usuarios_rol_id` (`rol_id`),
  CONSTRAINT `FK_899199fd151861c079720cc508f` FOREIGN KEY (`persona_id`) REFERENCES `personas` (`id`),
  CONSTRAINT `FK_9e519760a660751f4fa21453d3e` FOREIGN KEY (`rol_id`) REFERENCES `roles` (`id`),
  CONSTRAINT `chk_usuarios_account_status` CHECK ((`account_status` in (_utf8mb4'pending_email',_utf8mb4'active',_utf8mb4'suspended',_utf8mb4'disabled'))),
  CONSTRAINT `chk_usuarios_activo_proyeccion` CHECK (((`activo` in (0,1)) and (`activo` = (`account_status` = _utf8mb4'active')))),
  CONSTRAINT `chk_usuarios_email_normalized` CHECK (((char_length(`email_normalized`) > 0) and (`email_normalized` = lower(trim(`email_normalized`))))),
  CONSTRAINT `chk_usuarios_verificacion_estado` CHECK ((((`account_status` = _utf8mb4'active') and (`email_verified_at` is not null)) or ((`account_status` = _utf8mb4'pending_email') and (`email_verified_at` is null)) or (`account_status` in (_utf8mb4'suspended',_utf8mb4'disabled')))),
  CONSTRAINT `chk_usuarios_versiones` CHECK (((`email_version` >= 1) and (`authz_version` >= 1)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
