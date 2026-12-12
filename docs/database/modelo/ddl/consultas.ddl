-- Tabla: consultas   Dominio: Ficha clínica   Multitenancy: Por clínica
-- CAPTURA DE SOLO LECTURA de SHOW CREATE TABLE en odontologia_api_test (MySQL 8.0.40), 2026-12-12T11:29:05.010Z.
-- Es documentación, NO un script para ejecutar. La fuente de verdad es la migración ClinicalRecords1800000000012 (src/database/migrations/1800000000012-ClinicalRecords.ts).
-- Se omite AUTO_INCREMENT=<n> (contador de filas). Sin datos.

CREATE TABLE `consultas` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `clinic_id` int unsigned NOT NULL,
  `paciente_id` int unsigned NOT NULL,
  `profesional_id` int unsigned NOT NULL,
  `turno_id` int unsigned DEFAULT NULL,
  `fecha_atencion` datetime(6) NOT NULL,
  `motivo` varchar(300) COLLATE utf8mb4_unicode_ci NOT NULL,
  `evolucion` text COLLATE utf8mb4_unicode_ci,
  `observaciones` text COLLATE utf8mb4_unicode_ci,
  `status` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `completed_at` datetime(6) DEFAULT NULL,
  `voided_at` datetime(6) DEFAULT NULL,
  `void_reason` varchar(300) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_by` int unsigned NOT NULL,
  `updated_by` int unsigned DEFAULT NULL,
  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_consultas_clinic_id_id` (`clinic_id`,`id`),
  UNIQUE KEY `uq_consultas_turno` (`clinic_id`,`turno_id`),
  KEY `idx_consultas_paciente_fecha` (`clinic_id`,`paciente_id`,`fecha_atencion`),
  KEY `idx_consultas_profesional_fecha` (`clinic_id`,`profesional_id`,`fecha_atencion`),
  KEY `fk_consultas_created_by` (`created_by`),
  KEY `fk_consultas_updated_by` (`updated_by`),
  CONSTRAINT `fk_consultas_clinic_id` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_consultas_created_by` FOREIGN KEY (`created_by`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_consultas_paciente` FOREIGN KEY (`clinic_id`, `paciente_id`) REFERENCES `pacientes` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_consultas_profesional` FOREIGN KEY (`clinic_id`, `profesional_id`) REFERENCES `profesionales` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_consultas_turno` FOREIGN KEY (`clinic_id`, `turno_id`) REFERENCES `turnos` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_consultas_updated_by` FOREIGN KEY (`updated_by`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_consultas_estado_fechas` CHECK ((((`status` = _utf8mb4'in_progress') and (`completed_at` is null) and (`voided_at` is null)) or ((`status` = _utf8mb4'completed') and (`completed_at` is not null) and (`voided_at` is null)) or ((`status` = _utf8mb4'voided') and (`voided_at` is not null) and (`void_reason` is not null)))),
  CONSTRAINT `chk_consultas_motivo` CHECK ((char_length(trim(`motivo`)) > 0)),
  CONSTRAINT `chk_consultas_status` CHECK ((`status` in (_utf8mb4'in_progress',_utf8mb4'completed',_utf8mb4'voided')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
