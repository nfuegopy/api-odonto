import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * OD-006-G08 — Migración 07: invitaciones multirrol (G08b) y eventos de seguridad (G08a).
 * Solo esquema; código NO ejecutado contra ninguna base (requiere autorización DB1).
 *
 * clinic_invitations (G08b)
 * - Una invitación pertenece a UNA clínica; correo destino normalizado (ascii_bin,
 *   minúsculas, sin espacios) y, si ya existe, la cuenta destino (invited_user_id).
 * - token_hash binary(32) UNIQUE: nunca el token en claro. Reenviar rota el hash en la
 *   misma fila (resend_count, last_sent_at).
 * - status pending|accepted|revoked SIN default (R-L3-15); "vencida" se deriva de
 *   expires_at por reloj. active_slot = 1 solo si pending; UNIQUE(clinic_id,
 *   email_normalized, active_slot) => una sola invitación pendiente por clínica+correo.
 * - CHECK de coherencia estado/fechas/actores; expires_at > created_at.
 * - UNIQUE(clinic_id, id): destino de la FK compuesta de los roles.
 *
 * clinic_invitation_roles (G08b)
 * - PK (clinic_id, invitation_id, clinic_role_id): varios roles por invitación.
 * - FK compuesta (clinic_id, invitation_id) -> clinic_invitations(clinic_id, id): los
 *   roles no pueden colgar de una invitación de otra clínica. FK al catálogo clínico
 *   (nunca roles de plataforma).
 *
 * security_events (G08a)
 * - Append-only (sin updated_at). event_type, result success|denied|failed, actor,
 *   sujeto, clínica e invitación opcionales; details JSON solo con datos no secretos.
 *   NUNCA token, contraseña, correo ni cuerpo de mensajes (lo garantiza el servicio).
 *
 * Generales
 * - FKs RESTRICT/RESTRICT; CHECK deterministas y NULL-safe de la misma fila.
 * - Sin INSERT/UPDATE/DELETE.
 * - up aborta antes de DDL si alguna tabla ya existe o falta una dependencia
 *   (clinics, clinic_roles, usuarios); down en orden inverso solo con tablas vacías,
 *   sin FOREIGN_KEY_CHECKS=0.
 * - Riesgo R-L3-14: el DDL de MySQL hace commits implícitos entre CREATE TABLE.
 */
export const INVITATIONS_TABLES = [
  'clinic_invitations',
  'clinic_invitation_roles',
  'security_events',
] as const;

export const INVITATIONS_TABLES_EXIST_PREFLIGHT_SQL = [
  'SELECT COUNT(*) AS `total` FROM `information_schema`.`tables`',
  "WHERE `table_schema` = DATABASE() AND `table_name` IN ('clinic_invitations', 'clinic_invitation_roles', 'security_events')",
].join(' ');

export const INVITATIONS_DEPENDENCIES = [
  'clinics',
  'clinic_roles',
  'usuarios',
] as const;

export const INVITATIONS_DEPENDENCIES_PREFLIGHT_SQL = [
  'SELECT COUNT(*) AS `total` FROM `information_schema`.`tables`',
  "WHERE `table_schema` = DATABASE() AND `table_name` IN ('clinics', 'clinic_roles', 'usuarios')",
].join(' ');

export const CLINIC_INVITATIONS_CREATE_SQL = [
  'CREATE TABLE `clinic_invitations` (',
  '  `id` int unsigned NOT NULL AUTO_INCREMENT,',
  '  `clinic_id` int unsigned NOT NULL,',
  '  `email_normalized` varchar(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,',
  '  `invited_user_id` int unsigned NULL,',
  '  `invited_by` int unsigned NOT NULL,',
  '  `token_hash` binary(32) NOT NULL,',
  '  `status` varchar(20) NOT NULL,',
  '  `active_slot` tinyint unsigned NULL,',
  '  `created_at` datetime(6) NOT NULL,',
  '  `expires_at` datetime(6) NOT NULL,',
  '  `last_sent_at` datetime(6) NULL,',
  '  `resend_count` smallint unsigned NOT NULL DEFAULT 0,',
  '  `accepted_at` datetime(6) NULL,',
  '  `accepted_by` int unsigned NULL,',
  '  `revoked_at` datetime(6) NULL,',
  '  `revoked_by` int unsigned NULL,',
  '  `updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),',
  '  PRIMARY KEY (`id`),',
  '  UNIQUE KEY `uq_clinic_invitations_token_hash` (`token_hash`),',
  '  UNIQUE KEY `uq_clinic_invitations_clinic_email_slot` (`clinic_id`, `email_normalized`, `active_slot`),',
  '  UNIQUE KEY `uq_clinic_invitations_clinic_id_id` (`clinic_id`, `id`),',
  '  KEY `idx_clinic_invitations_email_status` (`email_normalized`, `status`),',
  '  KEY `idx_clinic_invitations_invited_user_id` (`invited_user_id`),',
  '  KEY `idx_clinic_invitations_invited_by` (`invited_by`),',
  '  KEY `idx_clinic_invitations_accepted_by` (`accepted_by`),',
  '  KEY `idx_clinic_invitations_revoked_by` (`revoked_by`),',
  '  CONSTRAINT `fk_clinic_invitations_clinic_id` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_clinic_invitations_invited_user_id` FOREIGN KEY (`invited_user_id`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_clinic_invitations_invited_by` FOREIGN KEY (`invited_by`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_clinic_invitations_accepted_by` FOREIGN KEY (`accepted_by`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_clinic_invitations_revoked_by` FOREIGN KEY (`revoked_by`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  "  CONSTRAINT `chk_clinic_invitations_status` CHECK (`status` IN ('pending', 'accepted', 'revoked')),",
  "  CONSTRAINT `chk_clinic_invitations_state` CHECK ((`status` = 'pending' AND `active_slot` IS NOT NULL AND `active_slot` = 1 AND `accepted_at` IS NULL AND `accepted_by` IS NULL AND `revoked_at` IS NULL AND `revoked_by` IS NULL) OR (`status` = 'accepted' AND `active_slot` IS NULL AND `accepted_at` IS NOT NULL AND `accepted_by` IS NOT NULL AND `revoked_at` IS NULL AND `revoked_by` IS NULL) OR (`status` = 'revoked' AND `active_slot` IS NULL AND `revoked_at` IS NOT NULL AND `accepted_at` IS NULL AND `accepted_by` IS NULL)),",
  '  CONSTRAINT `chk_clinic_invitations_expiry` CHECK (`expires_at` > `created_at`),',
  '  CONSTRAINT `chk_clinic_invitations_email_normalized` CHECK (CHAR_LENGTH(`email_normalized`) > 0 AND `email_normalized` = LOWER(TRIM(`email_normalized`)))',
  ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
].join('\n');

export const CLINIC_INVITATION_ROLES_CREATE_SQL = [
  'CREATE TABLE `clinic_invitation_roles` (',
  '  `clinic_id` int unsigned NOT NULL,',
  '  `invitation_id` int unsigned NOT NULL,',
  '  `clinic_role_id` int unsigned NOT NULL,',
  '  `created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),',
  '  PRIMARY KEY (`clinic_id`, `invitation_id`, `clinic_role_id`),',
  '  KEY `idx_clinic_invitation_roles_clinic_role_id` (`clinic_role_id`),',
  '  CONSTRAINT `fk_clinic_invitation_roles_invitation` FOREIGN KEY (`clinic_id`, `invitation_id`) REFERENCES `clinic_invitations` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_clinic_invitation_roles_clinic_role_id` FOREIGN KEY (`clinic_role_id`) REFERENCES `clinic_roles` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT',
  ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
].join('\n');

export const SECURITY_EVENTS_CREATE_SQL = [
  'CREATE TABLE `security_events` (',
  '  `id` int unsigned NOT NULL AUTO_INCREMENT,',
  '  `event_type` varchar(64) NOT NULL,',
  '  `result` varchar(20) NOT NULL,',
  '  `actor_user_id` int unsigned NULL,',
  '  `subject_user_id` int unsigned NULL,',
  '  `clinic_id` int unsigned NULL,',
  '  `invitation_id` int unsigned NULL,',
  '  `details` json NULL,',
  '  `occurred_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),',
  '  PRIMARY KEY (`id`),',
  '  KEY `idx_security_events_clinic_occurred` (`clinic_id`, `occurred_at`),',
  '  KEY `idx_security_events_subject_occurred` (`subject_user_id`, `occurred_at`),',
  '  KEY `idx_security_events_type_occurred` (`event_type`, `occurred_at`),',
  '  KEY `idx_security_events_actor_user_id` (`actor_user_id`),',
  '  KEY `idx_security_events_invitation_id` (`invitation_id`),',
  '  CONSTRAINT `fk_security_events_actor_user_id` FOREIGN KEY (`actor_user_id`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_security_events_subject_user_id` FOREIGN KEY (`subject_user_id`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_security_events_clinic_id` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  '  CONSTRAINT `fk_security_events_invitation_id` FOREIGN KEY (`invitation_id`) REFERENCES `clinic_invitations` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,',
  "  CONSTRAINT `chk_security_events_result` CHECK (`result` IN ('success', 'denied', 'failed')),",
  '  CONSTRAINT `chk_security_events_event_type` CHECK (CHAR_LENGTH(`event_type`) > 0)',
  ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
].join('\n');

/** Orden de creación (respeta FKs); down usa el orden inverso. */
export const INVITATIONS_AND_EVENTS_CREATE_ORDER = [
  CLINIC_INVITATIONS_CREATE_SQL,
  CLINIC_INVITATION_ROLES_CREATE_SQL,
  SECURITY_EVENTS_CREATE_SQL,
] as const;

export const INVITATIONS_AND_EVENTS_EMPTY_PREFLIGHTS = [
  'SELECT COUNT(*) AS `total` FROM `security_events`',
  'SELECT COUNT(*) AS `total` FROM `clinic_invitation_roles`',
  'SELECT COUNT(*) AS `total` FROM `clinic_invitations`',
] as const;

export const INVITATIONS_AND_EVENTS_DROP_ORDER = [
  'DROP TABLE `security_events`',
  'DROP TABLE `clinic_invitation_roles`',
  'DROP TABLE `clinic_invitations`',
] as const;

function extractSingleCount(result: unknown): number | null {
  if (!Array.isArray(result) || result.length !== 1) return null;
  const row: unknown = result[0];
  if (typeof row !== 'object' || row === null) return null;
  const raw = (row as Record<string, unknown>).total;
  if (typeof raw === 'number' && Number.isInteger(raw)) return raw;
  if (typeof raw === 'string' && /^\d+$/.test(raw)) return Number(raw);
  return null;
}

export class InvitationsAndEvents1800000000007 implements MigrationInterface {
  public readonly name = 'InvitationsAndEvents1800000000007';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const existing = extractSingleCount(
      await queryRunner.query(INVITATIONS_TABLES_EXIST_PREFLIGHT_SQL),
    );
    if (existing !== 0) {
      throw new Error(
        'Migración 1800000000007 (up) abortada antes de DDL: alguna tabla de invitaciones/eventos ya existe o el preflight es ilegible.',
      );
    }
    const dependencies = extractSingleCount(
      await queryRunner.query(INVITATIONS_DEPENDENCIES_PREFLIGHT_SQL),
    );
    if (dependencies !== INVITATIONS_DEPENDENCIES.length) {
      throw new Error(
        'Migración 1800000000007 (up) abortada antes de DDL: falta alguna dependencia (clinics, clinic_roles, usuarios) o el preflight es ilegible.',
      );
    }
    for (const sql of INVITATIONS_AND_EVENTS_CREATE_ORDER) {
      await queryRunner.query(sql);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const counts: Array<number | null> = [];
    for (const sql of INVITATIONS_AND_EVENTS_EMPTY_PREFLIGHTS) {
      counts.push(extractSingleCount(await queryRunner.query(sql)));
    }
    if (counts.some((count) => count !== 0)) {
      throw new Error(
        'Migración 1800000000007 (down) abortada antes de DDL: alguna tabla de invitaciones/eventos no está vacía o el preflight es ilegible.',
      );
    }
    for (const sql of INVITATIONS_AND_EVENTS_DROP_ORDER) {
      await queryRunner.query(sql);
    }
  }
}
