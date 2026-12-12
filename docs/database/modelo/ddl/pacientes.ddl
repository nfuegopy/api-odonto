-- Tabla: pacientes   Dominio: Pacientes y profesionales   Multitenancy: Por clínica
-- CAPTURA DE SOLO LECTURA de SHOW CREATE TABLE en odontologia_api_test (MySQL 8.0.40), 2026-12-12T11:29:05.010Z.
-- Es documentación, NO un script para ejecutar. La fuente de verdad es la migración ClinicPersonasPatientsProfessionals1800000000009 (src/database/migrations/1800000000009-ClinicPersonasPatientsProfessionals.ts).
-- Se omite AUTO_INCREMENT=<n> (contador de filas). Sin datos.

CREATE TABLE `pacientes` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `clinic_id` int unsigned NOT NULL,
  `persona_id` int unsigned NOT NULL,
  `numero_ficha` int unsigned NOT NULL,
  `status` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `responsable_persona_id` int unsigned DEFAULT NULL,
  `responsable_relacion` varchar(40) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `created_by` int unsigned NOT NULL,
  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_pacientes_clinic_id_id` (`clinic_id`,`id`),
  UNIQUE KEY `uq_pacientes_clinic_persona` (`clinic_id`,`persona_id`),
  UNIQUE KEY `uq_pacientes_clinic_ficha` (`clinic_id`,`numero_ficha`),
  KEY `idx_pacientes_responsable` (`clinic_id`,`responsable_persona_id`),
  KEY `fk_pacientes_created_by` (`created_by`),
  CONSTRAINT `fk_pacientes_clinic_id` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_pacientes_created_by` FOREIGN KEY (`created_by`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_pacientes_persona` FOREIGN KEY (`clinic_id`, `persona_id`) REFERENCES `clinic_personas` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_pacientes_responsable` FOREIGN KEY (`clinic_id`, `responsable_persona_id`) REFERENCES `clinic_personas` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_pacientes_ficha` CHECK ((`numero_ficha` >= 1)),
  CONSTRAINT `chk_pacientes_responsable_distinto` CHECK (((`responsable_persona_id` is null) or (`responsable_persona_id` <> `persona_id`))),
  CONSTRAINT `chk_pacientes_responsable_relacion` CHECK ((((`responsable_persona_id` is null) and (`responsable_relacion` is null)) or ((`responsable_persona_id` is not null) and (`responsable_relacion` is not null)))),
  CONSTRAINT `chk_pacientes_status` CHECK ((`status` in (_utf8mb4'active',_utf8mb4'inactive')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
