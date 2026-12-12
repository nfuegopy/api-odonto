-- Tabla: clinic_role_permissions   Dominio: Organización y multitenancy   Multitenancy: Compartida
-- CAPTURA DE SOLO LECTURA de SHOW CREATE TABLE en odontologia_api_test (MySQL 8.0.40), 2026-12-12T11:29:05.010Z.
-- Es documentación, NO un script para ejecutar. La fuente de verdad es la migración ClinicsAndRoles1800000000005 (src/database/migrations/1800000000005-ClinicsAndRoles.ts).
-- Se omite AUTO_INCREMENT=<n> (contador de filas). Sin datos.

CREATE TABLE `clinic_role_permissions` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `role_id` int unsigned NOT NULL,
  `permission_id` int unsigned NOT NULL,
  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_clinic_role_permissions_role_permission` (`role_id`,`permission_id`),
  KEY `idx_clinic_role_permissions_permission_id` (`permission_id`),
  CONSTRAINT `fk_clinic_role_permissions_permission_id` FOREIGN KEY (`permission_id`) REFERENCES `clinic_permissions` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_clinic_role_permissions_role_id` FOREIGN KEY (`role_id`) REFERENCES `clinic_roles` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
