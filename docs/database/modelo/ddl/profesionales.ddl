-- Tabla: profesionales   Dominio: Pacientes y profesionales   Multitenancy: Por clínica
-- CAPTURA DE SOLO LECTURA de SHOW CREATE TABLE en odontologia_api_test (MySQL 8.0.40), 2026-12-12T11:29:05.010Z.
-- Es documentación, NO un script para ejecutar. La fuente de verdad es la migración ClinicPersonasPatientsProfessionals1800000000009 (src/database/migrations/1800000000009-ClinicPersonasPatientsProfessionals.ts).
-- Se omite AUTO_INCREMENT=<n> (contador de filas). Sin datos.

CREATE TABLE `profesionales` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `clinic_id` int unsigned NOT NULL,
  `persona_id` int unsigned NOT NULL,
  `matricula` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `especialidad` varchar(60) COLLATE utf8mb4_unicode_ci NOT NULL,
  `membership_id` int unsigned DEFAULT NULL,
  `status` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `created_by` int unsigned NOT NULL,
  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_profesionales_clinic_id_id` (`clinic_id`,`id`),
  UNIQUE KEY `uq_profesionales_clinic_persona` (`clinic_id`,`persona_id`),
  UNIQUE KEY `uq_profesionales_clinic_matricula` (`clinic_id`,`matricula`),
  UNIQUE KEY `uq_profesionales_clinic_membership` (`clinic_id`,`membership_id`),
  KEY `fk_profesionales_created_by` (`created_by`),
  CONSTRAINT `fk_profesionales_clinic_id` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_profesionales_created_by` FOREIGN KEY (`created_by`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_profesionales_membership` FOREIGN KEY (`clinic_id`, `membership_id`) REFERENCES `clinic_memberships` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_profesionales_persona` FOREIGN KEY (`clinic_id`, `persona_id`) REFERENCES `clinic_personas` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_profesionales_especialidad` CHECK ((char_length(trim(`especialidad`)) > 0)),
  CONSTRAINT `chk_profesionales_status` CHECK ((`status` in (_utf8mb4'active',_utf8mb4'inactive')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
