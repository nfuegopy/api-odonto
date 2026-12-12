-- Tabla: tipos_documento   Dominio: Referenciales   Multitenancy: Compartida
-- CAPTURA DE SOLO LECTURA de SHOW CREATE TABLE en odontologia_api_test (MySQL 8.0.40), 2026-12-12T11:29:05.010Z.
-- Es documentación, NO un script para ejecutar. La fuente de verdad es la migración IdentityLegacyBaseline1800000000001 (src/database/migrations/1800000000001-IdentityLegacyBaseline.ts).
-- Se omite AUTO_INCREMENT=<n> (contador de filas). Sin datos.

CREATE TABLE `tipos_documento` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `nombre` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `codigo` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_tipos_documento_nombre` (`nombre`),
  UNIQUE KEY `uq_tipos_documento_codigo` (`codigo`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
