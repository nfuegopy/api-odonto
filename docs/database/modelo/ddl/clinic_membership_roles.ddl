-- Tabla: clinic_membership_roles   Dominio: Organización y multitenancy   Multitenancy: Por clínica
-- CAPTURA DE SOLO LECTURA de SHOW CREATE TABLE en odontologia_api_test (MySQL 8.0.40), 2026-12-12T11:29:05.010Z.
-- Es documentación, NO un script para ejecutar. La fuente de verdad es la migración MembershipsAndEmployees1800000000006 (src/database/migrations/1800000000006-MembershipsAndEmployees.ts).
-- Se omite AUTO_INCREMENT=<n> (contador de filas). Sin datos.

CREATE TABLE `clinic_membership_roles` (
  `clinic_id` int unsigned NOT NULL,
  `membership_id` int unsigned NOT NULL,
  `clinic_role_id` int unsigned NOT NULL,
  `status` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `revoked_at` datetime(6) DEFAULT NULL,
  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`clinic_id`,`membership_id`,`clinic_role_id`),
  KEY `idx_clinic_membership_roles_clinic_role_id` (`clinic_role_id`),
  CONSTRAINT `fk_clinic_membership_roles_clinic_role_id` FOREIGN KEY (`clinic_role_id`) REFERENCES `clinic_roles` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_clinic_membership_roles_membership` FOREIGN KEY (`clinic_id`, `membership_id`) REFERENCES `clinic_memberships` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_clinic_membership_roles_revocation` CHECK ((((`status` = _utf8mb4'active') and (`revoked_at` is null)) or ((`status` = _utf8mb4'revoked') and (`revoked_at` is not null)))),
  CONSTRAINT `chk_clinic_membership_roles_status` CHECK ((`status` in (_utf8mb4'active',_utf8mb4'revoked')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
