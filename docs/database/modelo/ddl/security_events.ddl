-- Tabla: security_events   Dominio: Identidad y autenticación   Multitenancy: Clínica opcional
-- CAPTURA DE SOLO LECTURA de SHOW CREATE TABLE en odontologia_api_test (MySQL 8.0.40), 2026-12-12T11:29:05.010Z.
-- Es documentación, NO un script para ejecutar. La fuente de verdad es la migración InvitationsAndEvents1800000000007 (src/database/migrations/1800000000007-InvitationsAndEvents.ts).
-- Se omite AUTO_INCREMENT=<n> (contador de filas). Sin datos.

CREATE TABLE `security_events` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `event_type` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `result` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `actor_user_id` int unsigned DEFAULT NULL,
  `subject_user_id` int unsigned DEFAULT NULL,
  `clinic_id` int unsigned DEFAULT NULL,
  `invitation_id` int unsigned DEFAULT NULL,
  `details` json DEFAULT NULL,
  `occurred_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  KEY `idx_security_events_clinic_occurred` (`clinic_id`,`occurred_at`),
  KEY `idx_security_events_subject_occurred` (`subject_user_id`,`occurred_at`),
  KEY `idx_security_events_type_occurred` (`event_type`,`occurred_at`),
  KEY `idx_security_events_actor_user_id` (`actor_user_id`),
  KEY `idx_security_events_invitation_id` (`invitation_id`),
  CONSTRAINT `fk_security_events_actor_user_id` FOREIGN KEY (`actor_user_id`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_security_events_clinic_id` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_security_events_invitation_id` FOREIGN KEY (`invitation_id`) REFERENCES `clinic_invitations` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_security_events_subject_user_id` FOREIGN KEY (`subject_user_id`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_security_events_event_type` CHECK ((char_length(`event_type`) > 0)),
  CONSTRAINT `chk_security_events_result` CHECK ((`result` in (_utf8mb4'success',_utf8mb4'denied',_utf8mb4'failed')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
