# L2: preview parcial derivada, NO EJECUTAR

Estado: lote L2 ACCEPT_OFFLINE (2026-11-19); las migraciones 02/03/08 no cambiaron desde esta captura (hash del helper verificado). Sigue siendo preview NO EJECUTADA ni validada en MySQL. Complementa 01-baseline-parcial.preview.md.

Captura exacta de strings enviados por up/down a un mock con tablas vacias; no es SQL generado por el driver ni validado en MySQL. No hubo conexiones. No mantener como esquema independiente. Orden global previsto 01,02,03,04,05,06,07,08; faltan migraciones intermedias.

CHECK requiere MySQL >=8.0.16. DATETIME no convierte zona horaria. UTC de todo el pool y DB1 pendientes. Los preflight no reemplazan la exclusion de escritores durante DDL, que tiene commits implicitos.

Helper geografico SHA256: `7d06bfc8bc9e76fdb80eb97493eb3384c5c1d80c8a4399bb31cb1312a4dd1eb8`

## 1800000000002-AccountAndGeographicKeys.ts

SHA256: `b20ab85840066f1e12ff85ca1b357bda4dcf7caebb77fd08d3e74262df0392b6`

### up

```sql
-- SOLO REFERENCIA: NO EJECUTAR
SELECT COUNT(*) AS `total` FROM `usuarios`;

SELECT COUNT(*) AS row_count FROM `paises`;

SELECT COUNT(*) AS row_count FROM `departamentos`;

SELECT COUNT(*) AS row_count FROM `ciudades`;

ALTER TABLE `usuarios` MODIFY COLUMN `rol_id` int unsigned NULL;

ALTER TABLE `usuarios` ALTER COLUMN `activo` SET DEFAULT 0;

ALTER TABLE `usuarios`
  ADD COLUMN `email_normalized` varchar(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  ADD COLUMN `account_status` varchar(20) NOT NULL DEFAULT 'pending_email',
  ADD COLUMN `email_verified_at` datetime(6) NULL,
  ADD COLUMN `email_version` int unsigned NOT NULL DEFAULT 1,
  ADD COLUMN `authz_version` int unsigned NOT NULL DEFAULT 1;

ALTER TABLE `usuarios` ADD UNIQUE KEY `uq_usuarios_email_normalized` (`email_normalized`);

ALTER TABLE `usuarios`
  ADD CONSTRAINT `chk_usuarios_account_status` CHECK (`account_status` IN ('pending_email','active','suspended','disabled')),
  ADD CONSTRAINT `chk_usuarios_activo_proyeccion` CHECK (`activo` IN (0,1) AND `activo` = (`account_status` = 'active')),
  ADD CONSTRAINT `chk_usuarios_verificacion_estado` CHECK ((`account_status` = 'active' AND `email_verified_at` IS NOT NULL) OR (`account_status` = 'pending_email' AND `email_verified_at` IS NULL) OR (`account_status` IN ('suspended','disabled'))),
  ADD CONSTRAINT `chk_usuarios_versiones` CHECK (`email_version` >= 1 AND `authz_version` >= 1),
  ADD CONSTRAINT `chk_usuarios_email_normalized` CHECK (CHAR_LENGTH(`email_normalized`) > 0 AND `email_normalized` = LOWER(TRIM(`email_normalized`)));

SELECT COUNT(*) AS row_count FROM `paises`;

SELECT COUNT(*) AS row_count FROM `departamentos`;

SELECT COUNT(*) AS row_count FROM `ciudades`;

ALTER TABLE `paises`
  ADD COLUMN `codigo_aplicacion` varchar(64) NOT NULL AFTER `nombre`,
  ADD COLUMN `codigo_oficial` varchar(32) NULL DEFAULT NULL AFTER `codigo_aplicacion`,
  ADD UNIQUE KEY `uq_paises_codigo_aplicacion` (`codigo_aplicacion`),
  ADD UNIQUE KEY `uq_paises_codigo_oficial` (`codigo_oficial`);

ALTER TABLE `departamentos`
  ADD COLUMN `codigo_aplicacion` varchar(64) NOT NULL AFTER `pais_id`,
  ADD COLUMN `codigo_oficial` varchar(32) NULL DEFAULT NULL AFTER `codigo_aplicacion`,
  ADD COLUMN `tipo` varchar(20) NOT NULL DEFAULT 'department' AFTER `codigo_oficial`,
  ADD UNIQUE KEY `uq_departamentos_pais_codigo_aplicacion` (`pais_id`, `codigo_aplicacion`),
  ADD UNIQUE KEY `uq_departamentos_pais_codigo_oficial` (`pais_id`, `codigo_oficial`),
  ADD CONSTRAINT `chk_departamentos_tipo` CHECK (`tipo` IN ('department', 'capital'));

ALTER TABLE `ciudades`
  ADD COLUMN `codigo_aplicacion` varchar(64) NOT NULL AFTER `departamento_id`,
  ADD COLUMN `codigo_oficial` varchar(32) NULL DEFAULT NULL AFTER `codigo_aplicacion`,
  ADD UNIQUE KEY `uq_ciudades_departamento_codigo_aplicacion` (`departamento_id`, `codigo_aplicacion`),
  ADD UNIQUE KEY `uq_ciudades_departamento_codigo_oficial` (`departamento_id`, `codigo_oficial`);
```

### down

```sql
-- SOLO REFERENCIA: NO EJECUTAR
SELECT COUNT(*) AS `total` FROM `usuarios`;

SELECT COUNT(*) AS row_count FROM `paises`;

SELECT COUNT(*) AS row_count FROM `departamentos`;

SELECT COUNT(*) AS row_count FROM `ciudades`;

SELECT COUNT(*) AS row_count FROM `ciudades`;

SELECT COUNT(*) AS row_count FROM `departamentos`;

SELECT COUNT(*) AS row_count FROM `paises`;

ALTER TABLE `ciudades`
  DROP INDEX `uq_ciudades_departamento_codigo_oficial`,
  DROP INDEX `uq_ciudades_departamento_codigo_aplicacion`,
  DROP COLUMN `codigo_oficial`,
  DROP COLUMN `codigo_aplicacion`;

ALTER TABLE `departamentos`
  DROP CHECK `chk_departamentos_tipo`,
  DROP INDEX `uq_departamentos_pais_codigo_oficial`,
  DROP INDEX `uq_departamentos_pais_codigo_aplicacion`,
  DROP COLUMN `tipo`,
  DROP COLUMN `codigo_oficial`,
  DROP COLUMN `codigo_aplicacion`;

ALTER TABLE `paises`
  DROP INDEX `uq_paises_codigo_oficial`,
  DROP INDEX `uq_paises_codigo_aplicacion`,
  DROP COLUMN `codigo_oficial`,
  DROP COLUMN `codigo_aplicacion`;

ALTER TABLE `usuarios`
  DROP CHECK `chk_usuarios_email_normalized`,
  DROP CHECK `chk_usuarios_versiones`,
  DROP CHECK `chk_usuarios_verificacion_estado`,
  DROP CHECK `chk_usuarios_activo_proyeccion`,
  DROP CHECK `chk_usuarios_account_status`;

ALTER TABLE `usuarios` DROP INDEX `uq_usuarios_email_normalized`;

ALTER TABLE `usuarios`
  DROP COLUMN `authz_version`,
  DROP COLUMN `email_version`,
  DROP COLUMN `email_verified_at`,
  DROP COLUMN `account_status`,
  DROP COLUMN `email_normalized`;

ALTER TABLE `usuarios` ALTER COLUMN `activo` SET DEFAULT 1;

ALTER TABLE `usuarios` MODIFY COLUMN `rol_id` int unsigned NOT NULL;
```

## 1800000000003-EmailVerification.ts

SHA256: `efddec9a92757a19207156fd7db401ab88597c1ddf478c0faf83dc3b8a900945`

### up

```sql
-- SOLO REFERENCIA: NO EJECUTAR
CREATE TABLE `email_verification_tokens` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int unsigned NOT NULL,
  `purpose` varchar(32) NOT NULL DEFAULT 'email_verification',
  `email_normalized` varchar(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `email_version` int unsigned NOT NULL,
  `token_hash` binary(32) NOT NULL,
  `active_slot` tinyint unsigned NULL DEFAULT 1,
  `created_at` datetime(6) NOT NULL,
  `expires_at` datetime(6) NOT NULL,
  `consumed_at` datetime(6) NULL,
  `revoked_at` datetime(6) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_email_verification_tokens_token_hash` (`token_hash`),
  UNIQUE KEY `uq_email_verification_tokens_user_purpose_slot` (`user_id`, `purpose`, `active_slot`),
  CONSTRAINT `fk_email_verification_tokens_user_id` FOREIGN KEY (`user_id`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_email_verification_tokens_purpose` CHECK (`purpose` = 'email_verification'),
  CONSTRAINT `chk_email_verification_tokens_active_slot` CHECK ((`consumed_at` IS NULL AND `revoked_at` IS NULL AND `active_slot` IS NOT NULL AND `active_slot` = 1) OR ((`consumed_at` IS NOT NULL OR `revoked_at` IS NOT NULL) AND `active_slot` IS NULL)),
  CONSTRAINT `chk_email_verification_tokens_terminal_exclusive` CHECK (NOT (`consumed_at` IS NOT NULL AND `revoked_at` IS NOT NULL)),
  CONSTRAINT `chk_email_verification_tokens_expiry` CHECK (`expires_at` > `created_at`),
  CONSTRAINT `chk_email_verification_tokens_email_version` CHECK (`email_version` >= 1),
  CONSTRAINT `chk_email_verification_tokens_email_normalized` CHECK (CHAR_LENGTH(`email_normalized`) > 0 AND `email_normalized` = LOWER(TRIM(`email_normalized`)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

### down

```sql
-- SOLO REFERENCIA: NO EJECUTAR
SELECT COUNT(*) AS `total` FROM `email_verification_tokens`;

DROP TABLE `email_verification_tokens`;
```

## 1800000000008-HashedAuthTokens.ts

SHA256: `24f331d330ee7088c864b1d8e256930ff852c5619654eceab916fedc7f7c9940`

### up

```sql
-- SOLO REFERENCIA: NO EJECUTAR
SELECT COUNT(*) AS row_count FROM `refresh_tokens`;

SELECT COUNT(*) AS row_count FROM `password_reset_tokens`;

ALTER TABLE `refresh_tokens`
  DROP FOREIGN KEY `FK_c8349fdadc1bc791125bdd8c855`,
  DROP INDEX `UQ_4542dd2f38a61354a040ba9fd57`,
  DROP COLUMN `token`,
  ADD COLUMN `token_hash` binary(32) NOT NULL AFTER `usuario_id`,
  ADD UNIQUE KEY `uq_refresh_tokens_token_hash` (`token_hash`),
  ADD CONSTRAINT `fk_refresh_tokens_usuario_id` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `chk_refresh_tokens_revocado_bool` CHECK (`revocado` IN (0, 1)),
  ADD CONSTRAINT `chk_refresh_tokens_expira_after_created` CHECK (`expira_en` > `created_at`);

ALTER TABLE `password_reset_tokens`
  DROP FOREIGN KEY `FK_115e409c8f4f906792458ca4e81`,
  DROP INDEX `UQ_ab673f0e63eac966762155508ee`,
  DROP COLUMN `token`,
  ADD COLUMN `token_hash` binary(32) NOT NULL AFTER `usuario_id`,
  ADD UNIQUE KEY `uq_password_reset_tokens_token_hash` (`token_hash`),
  ADD CONSTRAINT `fk_password_reset_tokens_usuario_id` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `chk_password_reset_tokens_usado_bool` CHECK (`usado` IN (0, 1)),
  ADD CONSTRAINT `chk_password_reset_tokens_expira_after_created` CHECK (`expira_en` > `created_at`);
```

### down

```sql
-- SOLO REFERENCIA: NO EJECUTAR
SELECT COUNT(*) AS row_count FROM `password_reset_tokens`;

SELECT COUNT(*) AS row_count FROM `refresh_tokens`;

ALTER TABLE `password_reset_tokens`
  DROP CHECK `chk_password_reset_tokens_expira_after_created`,
  DROP CHECK `chk_password_reset_tokens_usado_bool`,
  DROP FOREIGN KEY `fk_password_reset_tokens_usuario_id`,
  DROP INDEX `uq_password_reset_tokens_token_hash`,
  DROP COLUMN `token_hash`,
  ADD COLUMN `token` varchar(64) NOT NULL AFTER `usuario_id`,
  ADD UNIQUE KEY `UQ_ab673f0e63eac966762155508ee` (`token`),
  ADD CONSTRAINT `FK_115e409c8f4f906792458ca4e81` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE ON UPDATE NO ACTION;

ALTER TABLE `refresh_tokens`
  DROP CHECK `chk_refresh_tokens_expira_after_created`,
  DROP CHECK `chk_refresh_tokens_revocado_bool`,
  DROP FOREIGN KEY `fk_refresh_tokens_usuario_id`,
  DROP INDEX `uq_refresh_tokens_token_hash`,
  DROP COLUMN `token_hash`,
  ADD COLUMN `token` varchar(64) NOT NULL AFTER `usuario_id`,
  ADD UNIQUE KEY `UQ_4542dd2f38a61354a040ba9fd57` (`token`),
  ADD CONSTRAINT `FK_c8349fdadc1bc791125bdd8c855` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE ON UPDATE NO ACTION;
```

Desajustes abiertos: Pais UNIQUE duplicados y nombres FK/UNIQUE de tokens divergentes de entidades; ver VALIDACION_OD_006_L2.md. Regenerar captura tras correccion.
