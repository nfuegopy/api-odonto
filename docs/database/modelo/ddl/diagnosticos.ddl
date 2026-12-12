-- Tabla: diagnosticos   Dominio: Diagnósticos, planes y presupuestos   Multitenancy: Por clínica
-- CAPTURA DE SOLO LECTURA de SHOW CREATE TABLE en odontologia_api_test (MySQL 8.0.40), 2026-12-12T11:29:05.010Z.
-- Es documentación, NO un script para ejecutar. La fuente de verdad es la migración Treatments1800000000014 (src/database/migrations/1800000000014-Treatments.ts).
-- Se omite AUTO_INCREMENT=<n> (contador de filas). Sin datos.

CREATE TABLE `diagnosticos` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `clinic_id` int unsigned NOT NULL,
  `paciente_id` int unsigned NOT NULL,
  `profesional_id` int unsigned NOT NULL,
  `consulta_id` int unsigned DEFAULT NULL,
  `odontograma_registro_id` int unsigned DEFAULT NULL,
  `pieza` tinyint unsigned DEFAULT NULL,
  `superficie` char(1) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `descripcion` varchar(300) COLLATE utf8mb4_unicode_ci NOT NULL,
  `status` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
  `status_reason` varchar(300) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_by` int unsigned NOT NULL,
  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_diagnosticos_clinic_id_id` (`clinic_id`,`id`),
  KEY `idx_diagnosticos_paciente` (`clinic_id`,`paciente_id`,`status`),
  KEY `fk_diagnosticos_profesional` (`clinic_id`,`profesional_id`),
  KEY `fk_diagnosticos_consulta` (`clinic_id`,`consulta_id`),
  KEY `fk_diagnosticos_registro` (`clinic_id`,`odontograma_registro_id`),
  KEY `fk_diagnosticos_created_by` (`created_by`),
  CONSTRAINT `fk_diagnosticos_clinic_id` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_diagnosticos_consulta` FOREIGN KEY (`clinic_id`, `consulta_id`) REFERENCES `consultas` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_diagnosticos_created_by` FOREIGN KEY (`created_by`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_diagnosticos_paciente` FOREIGN KEY (`clinic_id`, `paciente_id`) REFERENCES `pacientes` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_diagnosticos_profesional` FOREIGN KEY (`clinic_id`, `profesional_id`) REFERENCES `profesionales` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_diagnosticos_registro` FOREIGN KEY (`clinic_id`, `odontograma_registro_id`) REFERENCES `odontograma_registros` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_diagnosticos_descripcion` CHECK ((char_length(trim(`descripcion`)) > 0)),
  CONSTRAINT `chk_diagnosticos_pieza` CHECK (((`pieza` is null) or (((`pieza` DIV 10) between 1 and 4) and ((`pieza` % 10) between 1 and 8)) or (((`pieza` DIV 10) between 5 and 8) and ((`pieza` % 10) between 1 and 5)))),
  CONSTRAINT `chk_diagnosticos_status` CHECK ((`status` in (_utf8mb4'active',_utf8mb4'resolved',_utf8mb4'voided'))),
  CONSTRAINT `chk_diagnosticos_superficie` CHECK (((`superficie` is null) or ((`pieza` is not null) and (`superficie` in (_utf8mb4'O',_utf8mb4'M',_utf8mb4'D',_utf8mb4'V',_utf8mb4'L'))))),
  CONSTRAINT `chk_diagnosticos_voided` CHECK (((`status` <> _utf8mb4'voided') or (`status_reason` is not null)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
