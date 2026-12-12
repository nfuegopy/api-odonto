-- Tabla: departamentos   Dominio: Referenciales   Multitenancy: Compartida
-- CAPTURA DE SOLO LECTURA de SHOW CREATE TABLE en odontologia_api_test (MySQL 8.0.40), 2026-12-12T11:29:05.010Z.
-- Es documentación, NO un script para ejecutar. La fuente de verdad es la migración IdentityLegacyBaseline1800000000001 (src/database/migrations/1800000000001-IdentityLegacyBaseline.ts); modificada por AccountAndGeographicKeys1800000000002.
-- Se omite AUTO_INCREMENT=<n> (contador de filas). Sin datos.

CREATE TABLE `departamentos` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `nombre` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `pais_id` int unsigned NOT NULL,
  `codigo_aplicacion` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `codigo_oficial` varchar(32) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `tipo` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'department',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_departamentos_pais_codigo_aplicacion` (`pais_id`,`codigo_aplicacion`),
  UNIQUE KEY `uq_departamentos_pais_codigo_oficial` (`pais_id`,`codigo_oficial`),
  KEY `idx_departamentos_pais_id` (`pais_id`),
  CONSTRAINT `fk_departamentos_pais_id` FOREIGN KEY (`pais_id`) REFERENCES `paises` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_departamentos_tipo` CHECK ((`tipo` in (_utf8mb4'department',_utf8mb4'capital')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
