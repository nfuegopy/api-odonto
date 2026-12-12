-- Tabla: clinic_invitations   Dominio: Organización y multitenancy   Multitenancy: Por clínica
-- CAPTURA DE SOLO LECTURA de SHOW CREATE TABLE en odontologia_api_test (MySQL 8.0.40), 2026-12-12T11:29:05.010Z.
-- Es documentación, NO un script para ejecutar. La fuente de verdad es la migración InvitationsAndEvents1800000000007 (src/database/migrations/1800000000007-InvitationsAndEvents.ts).
-- Se omite AUTO_INCREMENT=<n> (contador de filas). Sin datos.

CREATE TABLE `clinic_invitations` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `clinic_id` int unsigned NOT NULL,
  `email_normalized` varchar(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `invited_user_id` int unsigned DEFAULT NULL,
  `invited_by` int unsigned NOT NULL,
  `token_hash` binary(32) NOT NULL,
  `status` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `active_slot` tinyint unsigned DEFAULT NULL,
  `created_at` datetime(6) NOT NULL,
  `expires_at` datetime(6) NOT NULL,
  `last_sent_at` datetime(6) DEFAULT NULL,
  `resend_count` smallint unsigned NOT NULL DEFAULT '0',
  `accepted_at` datetime(6) DEFAULT NULL,
  `accepted_by` int unsigned DEFAULT NULL,
  `revoked_at` datetime(6) DEFAULT NULL,
  `revoked_by` int unsigned DEFAULT NULL,
  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_clinic_invitations_token_hash` (`token_hash`),
  UNIQUE KEY `uq_clinic_invitations_clinic_id_id` (`clinic_id`,`id`),
  UNIQUE KEY `uq_clinic_invitations_clinic_email_slot` (`clinic_id`,`email_normalized`,`active_slot`),
  KEY `idx_clinic_invitations_email_status` (`email_normalized`,`status`),
  KEY `idx_clinic_invitations_invited_user_id` (`invited_user_id`),
  KEY `idx_clinic_invitations_invited_by` (`invited_by`),
  KEY `idx_clinic_invitations_accepted_by` (`accepted_by`),
  KEY `idx_clinic_invitations_revoked_by` (`revoked_by`),
  CONSTRAINT `fk_clinic_invitations_accepted_by` FOREIGN KEY (`accepted_by`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_clinic_invitations_clinic_id` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_clinic_invitations_invited_by` FOREIGN KEY (`invited_by`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_clinic_invitations_invited_user_id` FOREIGN KEY (`invited_user_id`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_clinic_invitations_revoked_by` FOREIGN KEY (`revoked_by`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_clinic_invitations_email_normalized` CHECK (((char_length(`email_normalized`) > 0) and (`email_normalized` = lower(trim(`email_normalized`))))),
  CONSTRAINT `chk_clinic_invitations_expiry` CHECK ((`expires_at` > `created_at`)),
  CONSTRAINT `chk_clinic_invitations_state` CHECK ((((`status` = _utf8mb4'pending') and (`active_slot` is not null) and (`active_slot` = 1) and (`accepted_at` is null) and (`accepted_by` is null) and (`revoked_at` is null) and (`revoked_by` is null)) or ((`status` = _utf8mb4'accepted') and (`active_slot` is null) and (`accepted_at` is not null) and (`accepted_by` is not null) and (`revoked_at` is null) and (`revoked_by` is null)) or ((`status` = _utf8mb4'revoked') and (`active_slot` is null) and (`revoked_at` is not null) and (`accepted_at` is null) and (`accepted_by` is null)))),
  CONSTRAINT `chk_clinic_invitations_status` CHECK ((`status` in (_utf8mb4'pending',_utf8mb4'accepted',_utf8mb4'revoked')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
