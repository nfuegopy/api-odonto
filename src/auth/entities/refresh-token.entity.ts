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

export const REFRESH_TOKEN_HASH_BYTES = 32 as const;
export const REFRESH_TOKEN_DIGEST_PREFIX = 'odonto:refresh:' as const;

export interface RefreshTokenPersistenceShape {
  id: number;
  usuario_id: number;
  token_hash: Buffer;
  expira_en: Date;
  revocado: boolean;
  created_at: Date;
}

@Entity('refresh_tokens')
@Unique('uq_refresh_tokens_token_hash', ['token_hash'])
@Check('chk_refresh_tokens_revocado_bool', '`revocado` IN (0, 1)')
@Check('chk_refresh_tokens_expira_after_created', '`expira_en` > `created_at`')
export class RefreshToken implements RefreshTokenPersistenceShape {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ type: 'int', unsigned: true, nullable: false })
  usuario_id: number;

  @Column({
    name: 'token_hash',
    type: 'binary',
    length: REFRESH_TOKEN_HASH_BYTES,
    nullable: false,
  })
  token_hash: Buffer;

  @Column({ type: 'timestamp', nullable: false })
  expira_en: Date;

  @Column({ type: 'boolean', default: false, nullable: false })
  revocado: boolean;

  @CreateDateColumn({ type: 'timestamp' })
  created_at: Date;

  @ManyToOne(() => Usuario, {
    nullable: false,
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({
    name: 'usuario_id',
    foreignKeyConstraintName: 'fk_refresh_tokens_usuario_id',
  })
  usuario: Usuario;
}
