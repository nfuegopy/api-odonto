-- Tabla: clinic_agenda_settings   Dominio: Agenda   Multitenancy: Por clínica
-- CAPTURA DE SOLO LECTURA de SHOW CREATE TABLE en odontologia_api_test (MySQL 8.0.40), 2026-12-12T11:29:05.010Z.
-- Es documentación, NO un script para ejecutar. La fuente de verdad es la migración AgendaSchedules1800000000011 (src/database/migrations/1800000000011-AgendaSchedules.ts).
-- Se omite AUTO_INCREMENT=<n> (contador de filas). Sin datos.

CREATE TABLE `clinic_agenda_settings` (
  `clinic_id` int unsigned NOT NULL,
  `default_duration_min` smallint unsigned NOT NULL,
  `slot_step_min` smallint unsigned NOT NULL,
  `utc_offset_min` smallint NOT NULL,
  `updated_by` int unsigned DEFAULT NULL,
  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`clinic_id`),
  KEY `fk_clinic_agenda_settings_updated_by` (`updated_by`),
  CONSTRAINT `fk_clinic_agenda_settings_clinic_id` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_clinic_agenda_settings_updated_by` FOREIGN KEY (`updated_by`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_clinic_agenda_settings_duration` CHECK ((`default_duration_min` between 5 and 480)),
  CONSTRAINT `chk_clinic_agenda_settings_offset` CHECK ((`utc_offset_min` between -(720) and 840)),
  CONSTRAINT `chk_clinic_agenda_settings_step` CHECK ((`slot_step_min` in (5,10,15,20,30,60)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
