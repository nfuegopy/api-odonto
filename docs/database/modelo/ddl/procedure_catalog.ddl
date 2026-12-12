-- Tabla: procedure_catalog   Dominio: Diagnósticos, planes y presupuestos   Multitenancy: Compartida
-- CAPTURA DE SOLO LECTURA de SHOW CREATE TABLE en odontologia_api_test (MySQL 8.0.40), 2026-12-12T11:29:05.010Z.
-- Es documentación, NO un script para ejecutar. La fuente de verdad es la migración Treatments1800000000014 (src/database/migrations/1800000000014-Treatments.ts).
-- Se omite AUTO_INCREMENT=<n> (contador de filas). Sin datos.

CREATE TABLE `procedure_catalog` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `code` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
  `requires` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
  `default_price` bigint unsigned NOT NULL DEFAULT '0',
  `result_finding_type_id` int unsigned DEFAULT NULL,
  `active` tinyint(1) NOT NULL DEFAULT '1',
  `sort_order` smallint unsigned NOT NULL DEFAULT '100',
  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_procedure_catalog_code` (`code`),
  KEY `fk_procedure_catalog_result_finding` (`result_finding_type_id`),
  CONSTRAINT `fk_procedure_catalog_result_finding` FOREIGN KEY (`result_finding_type_id`) REFERENCES `dental_finding_types` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_procedure_catalog_requires` CHECK ((`requires` in (_utf8mb4'none',_utf8mb4'tooth',_utf8mb4'surface')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
