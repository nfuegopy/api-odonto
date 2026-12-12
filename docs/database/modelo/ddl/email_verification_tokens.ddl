-- Tabla: email_verification_tokens   Dominio: Identidad y autenticación   Multitenancy: Compartida
-- CAPTURA DE SOLO LECTURA de SHOW CREATE TABLE en odontologia_api_test (MySQL 8.0.40), 2026-12-12T11:29:05.010Z.
-- Es documentación, NO un script para ejecutar. La fuente de verdad es la migración EmailVerification1800000000003 (src/database/migrations/1800000000003-EmailVerification.ts).
-- Se omite AUTO_INCREMENT=<n> (contador de filas). Sin datos.

CREATE TABLE `email_verification_tokens` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int unsigned NOT NULL,
  `purpose` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'email_verification',
  `email_normalized` varchar(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `email_version` int unsigned NOT NULL,
  `token_hash` binary(32) NOT NULL,
  `active_slot` tinyint unsigned DEFAULT '1',
  `created_at` datetime(6) NOT NULL,
  `expires_at` datetime(6) NOT NULL,
  `consumed_at` datetime(6) DEFAULT NULL,
  `revoked_at` datetime(6) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_email_verification_tokens_token_hash` (`token_hash`),
  UNIQUE KEY `uq_email_verification_tokens_user_purpose_slot` (`user_id`,`purpose`,`active_slot`),
  CONSTRAINT `fk_email_verification_tokens_user_id` FOREIGN KEY (`user_id`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_email_verification_tokens_active_slot` CHECK ((((`consumed_at` is null) and (`revoked_at` is null) and (`active_slot` is not null) and (`active_slot` = 1)) or (((`consumed_at` is not null) or (`revoked_at` is not null)) and (`active_slot` is null)))),
  CONSTRAINT `chk_email_verification_tokens_email_normalized` CHECK (((char_length(`email_normalized`) > 0) and (`email_normalized` = lower(trim(`email_normalized`))))),
  CONSTRAINT `chk_email_verification_tokens_email_version` CHECK ((`email_version` >= 1)),
  CONSTRAINT `chk_email_verification_tokens_expiry` CHECK ((`expires_at` > `created_at`)),
  CONSTRAINT `chk_email_verification_tokens_purpose` CHECK ((`purpose` = _utf8mb4'email_verification')),
  CONSTRAINT `chk_email_verification_tokens_terminal_exclusive` CHECK (((`consumed_at` is null) or (`revoked_at` is null)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
