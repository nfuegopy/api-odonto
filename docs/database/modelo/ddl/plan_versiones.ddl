-- Tabla: plan_versiones   Dominio: Diagnósticos, planes y presupuestos   Multitenancy: Por clínica
-- CAPTURA DE SOLO LECTURA de SHOW CREATE TABLE en odontologia_api_test (MySQL 8.0.40), 2026-12-12T11:29:05.010Z.
-- Es documentación, NO un script para ejecutar. La fuente de verdad es la migración Treatments1800000000014 (src/database/migrations/1800000000014-Treatments.ts).
-- Se omite AUTO_INCREMENT=<n> (contador de filas). Sin datos.

CREATE TABLE `plan_versiones` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `clinic_id` int unsigned NOT NULL,
  `plan_id` int unsigned NOT NULL,
  `version` int unsigned NOT NULL,
  `evento` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `motivo` varchar(300) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `snapshot` json NOT NULL,
  `total` bigint unsigned NOT NULL,
  `created_by` int unsigned NOT NULL,
  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_plan_versiones_clinic_id_id` (`clinic_id`,`id`),
  UNIQUE KEY `uq_plan_versiones_plan_version` (`clinic_id`,`plan_id`,`version`),
  KEY `fk_plan_versiones_created_by` (`created_by`),
  CONSTRAINT `fk_plan_versiones_clinic_id` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_plan_versiones_created_by` FOREIGN KEY (`created_by`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_plan_versiones_plan` FOREIGN KEY (`clinic_id`, `plan_id`) REFERENCES `planes_tratamiento` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_plan_versiones_evento` CHECK ((`evento` in (_utf8mb4'proposed',_utf8mb4'accepted',_utf8mb4'rejected',_utf8mb4'modified',_utf8mb4'cancelled',_utf8mb4'completed'))),
  CONSTRAINT `chk_plan_versiones_snapshot` CHECK (json_valid(`snapshot`))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
