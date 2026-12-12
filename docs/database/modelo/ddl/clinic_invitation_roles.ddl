-- Tabla: clinic_invitation_roles   Dominio: Organización y multitenancy   Multitenancy: Por clínica
-- CAPTURA DE SOLO LECTURA de SHOW CREATE TABLE en odontologia_api_test (MySQL 8.0.40), 2026-12-12T11:29:05.010Z.
-- Es documentación, NO un script para ejecutar. La fuente de verdad es la migración InvitationsAndEvents1800000000007 (src/database/migrations/1800000000007-InvitationsAndEvents.ts).
-- Se omite AUTO_INCREMENT=<n> (contador de filas). Sin datos.

CREATE TABLE `clinic_invitation_roles` (
  `clinic_id` int unsigned NOT NULL,
  `invitation_id` int unsigned NOT NULL,
  `clinic_role_id` int unsigned NOT NULL,
  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`clinic_id`,`invitation_id`,`clinic_role_id`),
  KEY `idx_clinic_invitation_roles_clinic_role_id` (`clinic_role_id`),
  CONSTRAINT `fk_clinic_invitation_roles_clinic_role_id` FOREIGN KEY (`clinic_role_id`) REFERENCES `clinic_roles` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_clinic_invitation_roles_invitation` FOREIGN KEY (`clinic_id`, `invitation_id`) REFERENCES `clinic_invitations` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
