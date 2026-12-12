-- Tabla: user_platform_roles   Dominio: Identidad y autenticación   Multitenancy: Compartida
-- CAPTURA DE SOLO LECTURA de SHOW CREATE TABLE en odontologia_api_test (MySQL 8.0.40), 2026-12-12T11:29:05.010Z.
-- Es documentación, NO un script para ejecutar. La fuente de verdad es la migración PlatformRoles1800000000004 (src/database/migrations/1800000000004-PlatformRoles.ts).
-- Se omite AUTO_INCREMENT=<n> (contador de filas). Sin datos.

CREATE TABLE `user_platform_roles` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int unsigned NOT NULL,
  `role_id` int unsigned NOT NULL,
  `status` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'active',
  `revoked_at` datetime(6) DEFAULT NULL,
  `version` int unsigned NOT NULL DEFAULT '1',
  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_user_platform_roles_user_role` (`user_id`,`role_id`),
  KEY `idx_user_platform_roles_role_id` (`role_id`),
  CONSTRAINT `fk_user_platform_roles_role_id` FOREIGN KEY (`role_id`) REFERENCES `platform_roles` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_user_platform_roles_user_id` FOREIGN KEY (`user_id`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_user_platform_roles_revocation` CHECK ((((`status` = _utf8mb4'active') and (`revoked_at` is null)) or ((`status` = _utf8mb4'revoked') and (`revoked_at` is not null)))),
  CONSTRAINT `chk_user_platform_roles_status` CHECK ((`status` in (_utf8mb4'active',_utf8mb4'revoked'))),
  CONSTRAINT `chk_user_platform_roles_version` CHECK ((`version` >= 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
