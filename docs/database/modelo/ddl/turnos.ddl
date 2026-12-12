-- Tabla: turnos   Dominio: Agenda   Multitenancy: Por clínica
-- CAPTURA DE SOLO LECTURA de SHOW CREATE TABLE en odontologia_api_test (MySQL 8.0.40), 2026-12-12T11:29:05.010Z.
-- Es documentación, NO un script para ejecutar. La fuente de verdad es la migración Appointments1800000000010 (src/database/migrations/1800000000010-Appointments.ts).
-- Se omite AUTO_INCREMENT=<n> (contador de filas). Sin datos.

CREATE TABLE `turnos` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `clinic_id` int unsigned NOT NULL,
  `paciente_id` int unsigned NOT NULL,
  `profesional_id` int unsigned NOT NULL,
  `starts_at` datetime(6) NOT NULL,
  `ends_at` datetime(6) NOT NULL,
  `status` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `motivo` varchar(200) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `cancel_reason` varchar(200) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `cancelled_at` datetime(6) DEFAULT NULL,
  `created_by` int unsigned NOT NULL,
  `updated_by` int unsigned DEFAULT NULL,
  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_turnos_clinic_id_id` (`clinic_id`,`id`),
  KEY `idx_turnos_profesional_inicio` (`clinic_id`,`profesional_id`,`starts_at`),
  KEY `idx_turnos_paciente_inicio` (`clinic_id`,`paciente_id`,`starts_at`),
  KEY `idx_turnos_inicio` (`clinic_id`,`starts_at`),
  KEY `fk_turnos_created_by` (`created_by`),
  KEY `fk_turnos_updated_by` (`updated_by`),
  CONSTRAINT `fk_turnos_clinic_id` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_turnos_created_by` FOREIGN KEY (`created_by`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_turnos_paciente` FOREIGN KEY (`clinic_id`, `paciente_id`) REFERENCES `pacientes` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_turnos_profesional` FOREIGN KEY (`clinic_id`, `profesional_id`) REFERENCES `profesionales` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_turnos_updated_by` FOREIGN KEY (`updated_by`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_turnos_cancelacion` CHECK ((((`status` = _utf8mb4'cancelled') and (`cancelled_at` is not null)) or ((`status` <> _utf8mb4'cancelled') and (`cancelled_at` is null)))),
  CONSTRAINT `chk_turnos_intervalo` CHECK ((`ends_at` > `starts_at`)),
  CONSTRAINT `chk_turnos_status` CHECK ((`status` in (_utf8mb4'scheduled',_utf8mb4'confirmed',_utf8mb4'cancelled',_utf8mb4'attended',_utf8mb4'no_show')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
