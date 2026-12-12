-- Tabla: clinic_employees   Dominio: Organización y multitenancy   Multitenancy: Por clínica
-- CAPTURA DE SOLO LECTURA de SHOW CREATE TABLE en odontologia_api_test (MySQL 8.0.40), 2026-12-12T11:29:05.010Z.
-- Es documentación, NO un script para ejecutar. La fuente de verdad es la migración MembershipsAndEmployees1800000000006 (src/database/migrations/1800000000006-MembershipsAndEmployees.ts); modificada por ClinicEmployeesPersona1800000000015.
-- Se omite AUTO_INCREMENT=<n> (contador de filas). Sin datos.

CREATE TABLE `clinic_employees` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `clinic_id` int unsigned NOT NULL,
  `membership_id` int unsigned DEFAULT NULL,
  `employee_code` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `display_name` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
  `status` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_clinic_employees_clinic_employee_code` (`clinic_id`,`employee_code`),
  UNIQUE KEY `uq_clinic_employees_clinic_id_id` (`clinic_id`,`id`),
  UNIQUE KEY `uq_clinic_employees_clinic_membership` (`clinic_id`,`membership_id`),
  CONSTRAINT `fk_clinic_employees_clinic_id` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_clinic_employees_membership` FOREIGN KEY (`clinic_id`, `membership_id`) REFERENCES `clinic_memberships` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_clinic_employees_status` CHECK ((`status` in (_utf8mb4'active',_utf8mb4'inactive')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
