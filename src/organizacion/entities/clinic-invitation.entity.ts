import {
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Usuario } from '../../gestion/usuarios/entities/usuario.entity';
import { Clinic } from './clinic.entity';

export const CLINIC_INVITATION_STATUSES = [
  'pending',
  'accepted',
  'revoked',
] as const;
export type ClinicInvitationStatus =
  (typeof CLINIC_INVITATION_STATUSES)[number];

/** Separación de propósito del digest del token de invitación. */
export const CLINIC_INVITATION_DIGEST_PREFIX = 'odonto:invite:' as const;

/**
 * OD-006-G08b — Invitación a UNA clínica con uno o varios roles (solo esquema).
 *
 * - Roles en clinic_invitation_roles (FK compuesta); sin role_id singular.
 * - token_hash binary(32) UNIQUE; el token en claro nunca se persiste.
 * - status pending|accepted|revoked SIN default; "vencida" = expires_at <= ahora.
 * - active_slot = 1 solo si pending: UNIQUE(clinic_id, email_normalized, active_slot)
 *   permite una única pendiente por clínica y correo.
 * - created_at/expires_at sin default de BD: los fija el servicio (reloj UTC).
 * - CHECKs solo en el DDL de la migración 1800000000007 (synchronize=false).
 */
@Entity('clinic_invitations')
@Index('uq_clinic_invitations_token_hash', ['token_hash'], { unique: true })
@Index(
  'uq_clinic_invitations_clinic_email_slot',
  ['clinic_id', 'email_normalized', 'active_slot'],
  { unique: true },
)
@Index('uq_clinic_invitations_clinic_id_id', ['clinic_id', 'id'], {
  unique: true,
})
@Index('idx_clinic_invitations_email_status', ['email_normalized', 'status'])
@Index('idx_clinic_invitations_invited_user_id', ['invited_user_id'])
@Index('idx_clinic_invitations_invited_by', ['invited_by'])
@Index('idx_clinic_invitations_accepted_by', ['accepted_by'])
@Index('idx_clinic_invitations_revoked_by', ['revoked_by'])
@Check(
  'chk_clinic_invitations_status',
  "`status` IN ('pending', 'accepted', 'revoked')",
)
@Check(
  'chk_clinic_invitations_state',
  "(`status` = 'pending' AND `active_slot` IS NOT NULL AND `active_slot` = 1 AND `accepted_at` IS NULL AND `accepted_by` IS NULL AND `revoked_at` IS NULL AND `revoked_by` IS NULL) OR (`status` = 'accepted' AND `active_slot` IS NULL AND `accepted_at` IS NOT NULL AND `accepted_by` IS NOT NULL AND `revoked_at` IS NULL AND `revoked_by` IS NULL) OR (`status` = 'revoked' AND `active_slot` IS NULL AND `revoked_at` IS NOT NULL AND `accepted_at` IS NULL AND `accepted_by` IS NULL)",
)
@Check('chk_clinic_invitations_expiry', '`expires_at` > `created_at`')
@Check(
  'chk_clinic_invitations_email_normalized',
  'CHAR_LENGTH(`email_normalized`) > 0 AND `email_normalized` = LOWER(TRIM(`email_normalized`))',
)
export class ClinicInvitation {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ type: 'int', unsigned: true, nullable: false })
  clinic_id: number;

  @Column({
    type: 'varchar',
    length: 255,
    nullable: false,
    charset: 'ascii',
    collation: 'ascii_bin',
  })
  email_normalized: string;

  @Column({ type: 'int', unsigned: true, nullable: true })
  invited_user_id: number | null;

  @Column({ type: 'int', unsigned: true, nullable: false })
  invited_by: number;

  @Column({ type: 'binary', length: 32, nullable: false })
  token_hash: Buffer;

  @Column({ type: 'varchar', length: 20, nullable: false })
  status: ClinicInvitationStatus;

  @Column({ type: 'tinyint', unsigned: true, nullable: true })
  active_slot: 1 | null;

  @Column({ type: 'datetime', precision: 6, nullable: false })
  created_at: Date;

  @Column({ type: 'datetime', precision: 6, nullable: false })
  expires_at: Date;

  @Column({ type: 'datetime', precision: 6, nullable: true })
  last_sent_at: Date | null;

  @Column({ type: 'smallint', unsigned: true, nullable: false, default: 0 })
  resend_count: number;

  @Column({ type: 'datetime', precision: 6, nullable: true })
  accepted_at: Date | null;

  @Column({ type: 'int', unsigned: true, nullable: true })
  accepted_by: number | null;

  @Column({ type: 'datetime', precision: 6, nullable: true })
  revoked_at: Date | null;

  @Column({ type: 'int', unsigned: true, nullable: true })
  revoked_by: number | null;

  @Column({
    type: 'datetime',
    precision: 6,
    nullable: false,
    default: () => 'CURRENT_TIMESTAMP(6)',
    onUpdate: 'CURRENT_TIMESTAMP(6)',
  })
  updated_at: Date;

  @ManyToOne(() => Clinic, {
    nullable: false,
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({
    name: 'clinic_id',
    foreignKeyConstraintName: 'fk_clinic_invitations_clinic_id',
  })
  clinic: Clinic;

  @ManyToOne(() => Usuario, {
    nullable: true,
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({
    name: 'invited_user_id',
    foreignKeyConstraintName: 'fk_clinic_invitations_invited_user_id',
  })
  invitedUser: Usuario | null;

  @ManyToOne(() => Usuario, {
    nullable: false,
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({
    name: 'invited_by',
    foreignKeyConstraintName: 'fk_clinic_invitations_invited_by',
  })
  inviter: Usuario;

  @ManyToOne(() => Usuario, {
    nullable: true,
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({
    name: 'accepted_by',
    foreignKeyConstraintName: 'fk_clinic_invitations_accepted_by',
  })
  acceptor: Usuario | null;

  @ManyToOne(() => Usuario, {
    nullable: true,
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({
    name: 'revoked_by',
    foreignKeyConstraintName: 'fk_clinic_invitations_revoked_by',
  })
  revoker: Usuario | null;
}
