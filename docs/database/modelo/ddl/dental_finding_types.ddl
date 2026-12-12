-- Tabla: dental_finding_types   Dominio: Odontograma   Multitenancy: Compartida
-- CAPTURA DE SOLO LECTURA de SHOW CREATE TABLE en odontologia_api_test (MySQL 8.0.40), 2026-12-12T11:29:05.010Z.
-- Es documentación, NO un script para ejecutar. La fuente de verdad es la migración Odontogram1800000000013 (src/database/migrations/1800000000013-Odontogram.ts).
-- Se omite AUTO_INCREMENT=<n> (contador de filas). Sin datos.

CREATE TABLE `dental_finding_types` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `code` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `applies_to` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
  `category` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `color` char(7) COLLATE utf8mb4_unicode_ci NOT NULL,
  `is_absence` tinyint(1) NOT NULL DEFAULT '0',
  `active` tinyint(1) NOT NULL DEFAULT '1',
  `sort_order` smallint unsigned NOT NULL DEFAULT '100',
  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_dental_finding_types_code` (`code`),
  CONSTRAINT `chk_dental_finding_types_applies` CHECK ((`applies_to` in (_utf8mb4'tooth',_utf8mb4'surface',_utf8mb4'both'))),
  CONSTRAINT `chk_dental_finding_types_category` CHECK ((`category` in (_utf8mb4'condition',_utf8mb4'restoration',_utf8mb4'absence',_utf8mb4'prosthesis',_utf8mb4'other'))),
  CONSTRAINT `chk_dental_finding_types_color` CHECK (regexp_like(`color`,_utf8mb4'^#[0-9A-Fa-f]{6}$'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
