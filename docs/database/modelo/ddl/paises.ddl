-- Tabla: paises   Dominio: Referenciales   Multitenancy: Compartida
-- CAPTURA DE SOLO LECTURA de SHOW CREATE TABLE en odontologia_api_test (MySQL 8.0.40), 2026-12-12T11:29:05.010Z.
-- Es documentación, NO un script para ejecutar. La fuente de verdad es la migración IdentityLegacyBaseline1800000000001 (src/database/migrations/1800000000001-IdentityLegacyBaseline.ts); modificada por AccountAndGeographicKeys1800000000002.
-- Se omite AUTO_INCREMENT=<n> (contador de filas). Sin datos.

CREATE TABLE `paises` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `nombre` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `codigo_aplicacion` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `codigo_oficial` varchar(32) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_paises_nombre` (`nombre`),
  UNIQUE KEY `uq_paises_codigo_aplicacion` (`codigo_aplicacion`),
  UNIQUE KEY `uq_paises_codigo_oficial` (`codigo_oficial`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
