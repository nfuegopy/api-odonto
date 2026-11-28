import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Usuario } from '../../gestion/usuarios/entities/usuario.entity';

export const EMAIL_VERIFICATION_PURPOSE = 'email_verification' as const;
export type EmailVerificationPurpose = typeof EMAIL_VERIFICATION_PURPOSE;

/**
 * OD-006-G04 — Token de verificación de correo (solo esquema).
 *
 * - Nunca se persiste el token en claro: solo `token_hash` binary(32).
 * - `active_slot` = 1 para fila no terminal, NULL para consumida/revocada;
 *   UNIQUE(user_id,purpose,active_slot) impide dos tokens vigentes por usuario.
 * - `created_at`/`expires_at` sin default de BD: los fija el servicio con su reloj
 *   UTC inyectable (un único instante por transacción).
 * - CHECKs solo en el DDL de la migración 1800000000003 (TypeORM no sincroniza
 *   CHECK en MySQL; `synchronize=false`).
 */
@Entity('email_verification_tokens')
@Index(
  'uq_email_verification_tokens_user_purpose_slot',
  ['user_id', 'purpose', 'active_slot'],
  { unique: true },
)
export class EmailVerificationToken {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ type: 'int', unsigned: true, nullable: false })
  user_id: number;

  @Column({
    type: 'varchar',
    length: 32,
    nullable: false,
    default: EMAIL_VERIFICATION_PURPOSE,
  })
  purpose: EmailVerificationPurpose;

  @Column({
    type: 'varchar',
    length: 255,
    nullable: false,
    charset: 'ascii',
    collation: 'ascii_bin',
  })
  email_normalized: string;

  @Column({ type: 'int', unsigned: true, nullable: false })
  email_version: number;

  @Index('uq_email_verification_tokens_token_hash', { unique: true })
  @Column({ type: 'binary', length: 32, nullable: false })
  token_hash: Buffer;

  @Column({ type: 'tinyint', unsigned: true, nullable: true, default: 1 })
  active_slot: 1 | null;

  @Column({ type: 'datetime', precision: 6, nullable: false })
  created_at: Date;

  @Column({ type: 'datetime', precision: 6, nullable: false })
  expires_at: Date;

  @Column({ type: 'datetime', precision: 6, nullable: true })
  consumed_at: Date | null;

  @Column({ type: 'datetime', precision: 6, nullable: true })
  revoked_at: Date | null;

  @ManyToOne(() => Usuario, {
    nullable: false,
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({
    name: 'user_id',
    foreignKeyConstraintName: 'fk_email_verification_tokens_user_id',
  })
  user: Usuario;
}
