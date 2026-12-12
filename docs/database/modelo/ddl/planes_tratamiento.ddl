-- Tabla: planes_tratamiento   Dominio: Diagnósticos, planes y presupuestos   Multitenancy: Por clínica
-- CAPTURA DE SOLO LECTURA de SHOW CREATE TABLE en odontologia_api_test (MySQL 8.0.40), 2026-12-12T11:29:05.010Z.
-- Es documentación, NO un script para ejecutar. La fuente de verdad es la migración Treatments1800000000014 (src/database/migrations/1800000000014-Treatments.ts).
-- Se omite AUTO_INCREMENT=<n> (contador de filas). Sin datos.

CREATE TABLE `planes_tratamiento` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `clinic_id` int unsigned NOT NULL,
  `paciente_id` int unsigned NOT NULL,
  `profesional_id` int unsigned NOT NULL,
  `titulo` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
  `observaciones` text COLLATE utf8mb4_unicode_ci,
  `status` varchar(12) COLLATE utf8mb4_unicode_ci NOT NULL,
  `version` int unsigned NOT NULL DEFAULT '1',
  `moneda` char(3) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'PYG',
  `subtotal` bigint unsigned NOT NULL DEFAULT '0',
  `descuento` bigint unsigned NOT NULL DEFAULT '0',
  `descuento_motivo` varchar(300) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `total` bigint unsigned NOT NULL DEFAULT '0',
  `decision_at` datetime(6) DEFAULT NULL,
  `decision_nota` varchar(300) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_by` int unsigned NOT NULL,
  `updated_by` int unsigned DEFAULT NULL,
  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_planes_tratamiento_clinic_id_id` (`clinic_id`,`id`),
  KEY `idx_planes_tratamiento_paciente` (`clinic_id`,`paciente_id`,`status`),
  KEY `fk_planes_tratamiento_profesional` (`clinic_id`,`profesional_id`),
  KEY `fk_planes_tratamiento_created_by` (`created_by`),
  KEY `fk_planes_tratamiento_updated_by` (`updated_by`),
  CONSTRAINT `fk_planes_tratamiento_clinic_id` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_planes_tratamiento_created_by` FOREIGN KEY (`created_by`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_planes_tratamiento_paciente` FOREIGN KEY (`clinic_id`, `paciente_id`) REFERENCES `pacientes` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_planes_tratamiento_profesional` FOREIGN KEY (`clinic_id`, `profesional_id`) REFERENCES `profesionales` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_planes_tratamiento_updated_by` FOREIGN KEY (`updated_by`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_planes_tratamiento_descuento` CHECK (((`descuento` = 0) or (`descuento_motivo` is not null))),
  CONSTRAINT `chk_planes_tratamiento_moneda` CHECK ((`moneda` = _utf8mb4'PYG')),
  CONSTRAINT `chk_planes_tratamiento_status` CHECK ((`status` in (_utf8mb4'draft',_utf8mb4'proposed',_utf8mb4'accepted',_utf8mb4'rejected',_utf8mb4'in_progress',_utf8mb4'completed',_utf8mb4'cancelled'))),
  CONSTRAINT `chk_planes_tratamiento_titulo` CHECK ((char_length(trim(`titulo`)) > 0)),
  CONSTRAINT `chk_planes_tratamiento_total` CHECK (((`descuento` <= `subtotal`) and (`total` = (`subtotal` - `descuento`))))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
