-- Tabla: clinic_memberships   Dominio: Organización y multitenancy   Multitenancy: Por clínica
-- CAPTURA DE SOLO LECTURA de SHOW CREATE TABLE en odontologia_api_test (MySQL 8.0.40), 2026-12-12T11:29:05.010Z.
-- Es documentación, NO un script para ejecutar. La fuente de verdad es la migración MembershipsAndEmployees1800000000006 (src/database/migrations/1800000000006-MembershipsAndEmployees.ts).
-- Se omite AUTO_INCREMENT=<n> (contador de filas). Sin datos.

CREATE TABLE `clinic_memberships` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `clinic_id` int unsigned NOT NULL,
  `user_id` int unsigned NOT NULL,
  `status` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `authz_version` int unsigned NOT NULL DEFAULT '1',
  `suspended_at` datetime(6) DEFAULT NULL,
  `revoked_at` datetime(6) DEFAULT NULL,
  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_clinic_memberships_clinic_user` (`clinic_id`,`user_id`),
  UNIQUE KEY `uq_clinic_memberships_clinic_id_id` (`clinic_id`,`id`),
  KEY `idx_clinic_memberships_user_id_status` (`user_id`,`status`),
  CONSTRAINT `fk_clinic_memberships_clinic_id` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_clinic_memberships_user_id` FOREIGN KEY (`user_id`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_clinic_memberships_authz_version` CHECK ((`authz_version` >= 1)),
  CONSTRAINT `chk_clinic_memberships_status` CHECK ((`status` in (_utf8mb4'active',_utf8mb4'suspended',_utf8mb4'revoked'))),
  CONSTRAINT `chk_clinic_memberships_status_dates` CHECK ((((`status` = _utf8mb4'active') and (`suspended_at` is null) and (`revoked_at` is null)) or ((`status` = _utf8mb4'suspended') and (`suspended_at` is not null) and (`revoked_at` is null)) or ((`status` = _utf8mb4'revoked') and (`revoked_at` is not null))))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
