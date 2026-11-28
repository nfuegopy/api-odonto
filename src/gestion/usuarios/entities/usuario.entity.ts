/* eslint-disable prettier/prettier */

import {
  Column,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  ManyToOne,
  JoinColumn,
  BeforeInsert,
} from 'typeorm';
import { Persona } from '../../personas/entities/persona.entity';
import { Role } from '../../../referenciales/parametros/roles/entities/role.entity';
import * as bcrypt from 'bcrypt';

/**
 * Autoridad única del estado de cuenta (OD-006-G03a). `email_verified_at` es
 * evidencia de propiedad del correo, no un segundo estado habilitante.
 */
export const ACCOUNT_STATUSES = [
  'pending_email',
  'active',
  'suspended',
  'disabled',
] as const;

export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

/**
 * Los CHECK de estado/verificación/proyección viven únicamente en el DDL de la
 * migración 1800000000002 (TypeORM 0.3 no sincroniza CHECK en MySQL y
 * `synchronize=false`).
 */
@Entity('usuarios')
export class Usuario {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ type: 'varchar', length: 255, nullable: false, unique: true })
  email: string;

  /** Correo normalizado (trim + minúsculas, sin quitar `+` ni puntos), ASCII binario. */
  @Index('uq_usuarios_email_normalized', { unique: true })
  @Column({
    type: 'varchar',
    length: 255,
    nullable: false,
    charset: 'ascii',
    collation: 'ascii_bin',
  })
  email_normalized: string;

  @Column({ type: 'varchar', length: 255, nullable: false })
  password: string;

  @Column({ type: 'int', unsigned: true })
  persona_id: number;

  /** Rol global legacy: nullable; nunca concede autoridad clínica. */
  @Column({ type: 'int', unsigned: true, nullable: true })
  rol_id: number | null;

  @Column({ type: 'timestamp', default: () => 'CURRENT_TIMESTAMP' })
  fecha_creacion: Date;

  @Column({
    type: 'varchar',
    length: 20,
    nullable: false,
    default: 'pending_email',
  })
  account_status: AccountStatus;

  @Column({ type: 'datetime', precision: 6, nullable: true })
  email_verified_at: Date | null;

  @Column({ type: 'int', unsigned: true, nullable: false, default: 1 })
  email_version: number;

  @Column({ type: 'int', unsigned: true, nullable: false, default: 1 })
  authz_version: number;

  /**
   * Proyección de compatibilidad de `account_status = 'active'` (CHECK en DDL).
   * No es una decisión independiente de acceso.
   */
  @Column({ type: 'boolean', default: false })
  activo: boolean;

  @Column({
    type: 'boolean',
    name: 'es_temporal',
    default: false,
    comment:
      'Indica si el usuario fue creado automáticamente durante una cotización rápida',
  })
  es_temporal: boolean;

  @ManyToOne(() => Persona, { eager: true })
  @JoinColumn({ name: 'persona_id' })
  persona: Persona;

  @ManyToOne(() => Role, { eager: true, nullable: true })
  @JoinColumn({ name: 'rol_id' })
  rol: Role | null;

  @BeforeInsert()
  async hashPassword() {
    // Inserts receive plaintext. Credential updates write their own hash explicitly.
    this.password = await bcrypt.hash(this.password, 10);
  }
}
