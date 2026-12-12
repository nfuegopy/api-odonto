-- Tabla: odontogramas   Dominio: Odontograma   Multitenancy: Por clínica
-- CAPTURA DE SOLO LECTURA de SHOW CREATE TABLE en odontologia_api_test (MySQL 8.0.40), 2026-12-12T11:29:05.010Z.
-- Es documentación, NO un script para ejecutar. La fuente de verdad es la migración Odontogram1800000000013 (src/database/migrations/1800000000013-Odontogram.ts).
-- Se omite AUTO_INCREMENT=<n> (contador de filas). Sin datos.

CREATE TABLE `odontogramas` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `clinic_id` int unsigned NOT NULL,
  `paciente_id` int unsigned NOT NULL,
  `denticion` varchar(12) COLLATE utf8mb4_unicode_ci NOT NULL,
  `updated_by` int unsigned NOT NULL,
  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_odontogramas_clinic_id_id` (`clinic_id`,`id`),
  UNIQUE KEY `uq_odontogramas_paciente` (`clinic_id`,`paciente_id`),
  KEY `fk_odontogramas_updated_by` (`updated_by`),
  CONSTRAINT `fk_odontogramas_clinic_id` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_odontogramas_paciente` FOREIGN KEY (`clinic_id`, `paciente_id`) REFERENCES `pacientes` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_odontogramas_updated_by` FOREIGN KEY (`updated_by`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_odontogramas_denticion` CHECK ((`denticion` in (_utf8mb4'permanente',_utf8mb4'temporal',_utf8mb4'mixta')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
