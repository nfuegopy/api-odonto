import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { Usuario } from '../../gestion/usuarios/entities/usuario.entity';

export const PASSWORD_RESET_TOKEN_HASH_BYTES = 32 as const;
export const PASSWORD_RESET_TOKEN_DIGEST_PREFIX = 'odonto:reset:' as const;

export interface PasswordResetTokenPersistenceShape {
  id: number;
  usuario_id: number;
  token_hash: Buffer;
  expira_en: Date;
  usado: boolean;
  created_at: Date;
}

@Entity('password_reset_tokens')
@Unique('uq_password_reset_tokens_token_hash', ['token_hash'])
@Check('chk_password_reset_tokens_usado_bool', '`usado` IN (0, 1)')
@Check(
  'chk_password_reset_tokens_expira_after_created',
  '`expira_en` > `created_at`',
)
export class PasswordResetToken implements PasswordResetTokenPersistenceShape {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ type: 'int', unsigned: true, nullable: false })
  usuario_id: number;

  @Column({
    name: 'token_hash',
    type: 'binary',
    length: PASSWORD_RESET_TOKEN_HASH_BYTES,
    nullable: false,
  })
  token_hash: Buffer;

  @Column({ type: 'timestamp', nullable: false })
  expira_en: Date;

  @Column({ type: 'boolean', default: false, nullable: false })
  usado: boolean;

  @CreateDateColumn({ type: 'timestamp' })
  created_at: Date;

  @ManyToOne(() => Usuario, {
    nullable: false,
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({
    name: 'usuario_id',
    foreignKeyConstraintName: 'fk_password_reset_tokens_usuario_id',
  })
  usuario: Usuario;
}
