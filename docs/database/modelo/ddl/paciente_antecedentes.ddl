-- Tabla: paciente_antecedentes   Dominio: Ficha clínica   Multitenancy: Por clínica
-- CAPTURA DE SOLO LECTURA de SHOW CREATE TABLE en odontologia_api_test (MySQL 8.0.40), 2026-12-12T11:29:05.010Z.
-- Es documentación, NO un script para ejecutar. La fuente de verdad es la migración ClinicalRecords1800000000012 (src/database/migrations/1800000000012-ClinicalRecords.ts).
-- Se omite AUTO_INCREMENT=<n> (contador de filas). Sin datos.

CREATE TABLE `paciente_antecedentes` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `clinic_id` int unsigned NOT NULL,
  `paciente_id` int unsigned NOT NULL,
  `condiciones` json NOT NULL,
  `alergias` text COLLATE utf8mb4_unicode_ci,
  `medicacion` text COLLATE utf8mb4_unicode_ci,
  `otros` text COLLATE utf8mb4_unicode_ci,
  `updated_by` int unsigned NOT NULL,
  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_paciente_antecedentes_clinic_id_id` (`clinic_id`,`id`),
  UNIQUE KEY `uq_paciente_antecedentes_paciente` (`clinic_id`,`paciente_id`),
  KEY `fk_paciente_antecedentes_updated_by` (`updated_by`),
  CONSTRAINT `fk_paciente_antecedentes_clinic_id` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_paciente_antecedentes_paciente` FOREIGN KEY (`clinic_id`, `paciente_id`) REFERENCES `pacientes` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_paciente_antecedentes_updated_by` FOREIGN KEY (`updated_by`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_paciente_antecedentes_condiciones` CHECK ((json_valid(`condiciones`) and (json_type(`condiciones`) = _utf8mb4'ARRAY')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
