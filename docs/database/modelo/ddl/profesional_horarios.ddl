-- Tabla: profesional_horarios   Dominio: Agenda   Multitenancy: Por clínica
-- CAPTURA DE SOLO LECTURA de SHOW CREATE TABLE en odontologia_api_test (MySQL 8.0.40), 2026-12-12T11:29:05.010Z.
-- Es documentación, NO un script para ejecutar. La fuente de verdad es la migración AgendaSchedules1800000000011 (src/database/migrations/1800000000011-AgendaSchedules.ts).
-- Se omite AUTO_INCREMENT=<n> (contador de filas). Sin datos.

CREATE TABLE `profesional_horarios` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `clinic_id` int unsigned NOT NULL,
  `profesional_id` int unsigned NOT NULL,
  `dia_semana` tinyint unsigned NOT NULL,
  `hora_inicio` time NOT NULL,
  `hora_fin` time NOT NULL,
  `created_by` int unsigned NOT NULL,
  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_profesional_horarios_clinic_id_id` (`clinic_id`,`id`),
  KEY `idx_profesional_horarios_profesional_dia` (`clinic_id`,`profesional_id`,`dia_semana`),
  KEY `fk_profesional_horarios_created_by` (`created_by`),
  CONSTRAINT `fk_profesional_horarios_clinic_id` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_profesional_horarios_created_by` FOREIGN KEY (`created_by`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_profesional_horarios_profesional` FOREIGN KEY (`clinic_id`, `profesional_id`) REFERENCES `profesionales` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_profesional_horarios_dia` CHECK ((`dia_semana` between 1 and 7)),
  CONSTRAINT `chk_profesional_horarios_intervalo` CHECK ((`hora_fin` > `hora_inicio`))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
