-- Tabla: password_reset_tokens   Dominio: Identidad y autenticación   Multitenancy: Compartida
-- CAPTURA DE SOLO LECTURA de SHOW CREATE TABLE en odontologia_api_test (MySQL 8.0.40), 2026-12-12T11:29:05.010Z.
-- Es documentación, NO un script para ejecutar. La fuente de verdad es la migración IdentityLegacyBaseline1800000000001 (src/database/migrations/1800000000001-IdentityLegacyBaseline.ts); modificada por HashedAuthTokens1800000000008.
-- Se omite AUTO_INCREMENT=<n> (contador de filas). Sin datos.

CREATE TABLE `password_reset_tokens` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `usuario_id` int unsigned NOT NULL,
  `token_hash` binary(32) NOT NULL,
  `expira_en` timestamp NOT NULL,
  `usado` tinyint NOT NULL DEFAULT '0',
  `created_at` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_password_reset_tokens_token_hash` (`token_hash`),
  KEY `idx_password_reset_tokens_usuario_id` (`usuario_id`),
  CONSTRAINT `fk_password_reset_tokens_usuario_id` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_password_reset_tokens_expira_after_created` CHECK ((`expira_en` > `created_at`)),
  CONSTRAINT `chk_password_reset_tokens_usado_bool` CHECK ((`usado` in (0,1)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
