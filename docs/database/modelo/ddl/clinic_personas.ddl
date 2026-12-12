-- Tabla: clinic_personas   Dominio: Pacientes y profesionales   Multitenancy: Por clínica
-- CAPTURA DE SOLO LECTURA de SHOW CREATE TABLE en odontologia_api_test (MySQL 8.0.40), 2026-12-12T11:29:05.010Z.
-- Es documentación, NO un script para ejecutar. La fuente de verdad es la migración ClinicPersonasPatientsProfessionals1800000000009 (src/database/migrations/1800000000009-ClinicPersonasPatientsProfessionals.ts).
-- Se omite AUTO_INCREMENT=<n> (contador de filas). Sin datos.

CREATE TABLE `clinic_personas` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `clinic_id` int unsigned NOT NULL,
  `nombre` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `apellido` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `documento_tipo` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `documento_numero` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `fecha_nacimiento` date DEFAULT NULL,
  `telefono` varchar(30) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `email` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `direccion` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `ciudad` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `status` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `created_by` int unsigned NOT NULL,
  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_clinic_personas_clinic_id_id` (`clinic_id`,`id`),
  UNIQUE KEY `uq_clinic_personas_documento` (`clinic_id`,`documento_tipo`,`documento_numero`),
  KEY `idx_clinic_personas_nombre` (`clinic_id`,`apellido`,`nombre`),
  KEY `idx_clinic_personas_documento_numero` (`clinic_id`,`documento_numero`),
  KEY `fk_clinic_personas_created_by` (`created_by`),
  CONSTRAINT `fk_clinic_personas_clinic_id` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_clinic_personas_created_by` FOREIGN KEY (`created_by`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_clinic_personas_documento_par` CHECK ((((`documento_tipo` is null) and (`documento_numero` is null)) or ((`documento_tipo` is not null) and (`documento_numero` is not null)))),
  CONSTRAINT `chk_clinic_personas_documento_tipo` CHECK (((`documento_tipo` is null) or (`documento_tipo` in (_utf8mb4'ci',_utf8mb4'pasaporte',_utf8mb4'extranjero',_utf8mb4'otro')))),
  CONSTRAINT `chk_clinic_personas_nombre` CHECK (((char_length(trim(`nombre`)) > 0) and (char_length(trim(`apellido`)) > 0))),
  CONSTRAINT `chk_clinic_personas_status` CHECK ((`status` in (_utf8mb4'active',_utf8mb4'inactive')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
