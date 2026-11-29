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

export const CLINIC_MEMBERSHIP_STATUSES = [
  'active',
  'suspended',
  'revoked',
] as const;
export type ClinicMembershipStatus =
  (typeof CLINIC_MEMBERSHIP_STATUSES)[number];

/**
 * OD-006-G07 — Membresía: acceso de un usuario a una clínica (solo esquema).
 *
 * - Una membresía por clínica y usuario: UNIQUE(clinic_id, user_id). La reactivación
 *   de una membresía `revoked` se hace sobre la MISMA fila (R-L3-03).
 * - UNIQUE(clinic_id, id): destino de las FKs compuestas (clinic_id, membership_id)
 *   de clinic_membership_roles y clinic_employees (aislamiento entre clínicas).
 * - Sin rol singular: los roles salen de clinic_membership_roles (multirrol).
 * - status ∈ {active, suspended, revoked}, NOT NULL SIN default (R-L3-15); fechas
 *   suspended_at/revoked_at coherentes con el estado (CHECK NULL-safe).
 * - authz_version >= 1, empieza en 1; cada cambio de estado o de roles lo incrementa.
 *   La integración con JWT/servicios/guards queda pendiente (no es parte de G07).
 * - El esquema NO bloquea el acceso: que solo una membresía `active` en una clínica
 *   `active` conceda permisos lo aplican guards y servicios posteriores.
 * - Sin relación con platform_roles, user_platform_roles ni la tabla legacy `roles`.
 * - Decisiones: docs/OD_006_DECISIONES_L3.md; ticket .ai-local/delegaciones/OD-006-G07.md.
 */
@Entity('clinic_memberships')
@Index('uq_clinic_memberships_clinic_user', ['clinic_id', 'user_id'], {
  unique: true,
})
@Index('uq_clinic_memberships_clinic_id_id', ['clinic_id', 'id'], {
  unique: true,
})
@Index('idx_clinic_memberships_user_id_status', ['user_id', 'status'])
@Check(
  'chk_clinic_memberships_status',
  "`status` IN ('active', 'suspended', 'revoked')",
)
@Check(
  'chk_clinic_memberships_status_dates',
  "(`status` = 'active' AND `suspended_at` IS NULL AND `revoked_at` IS NULL) OR (`status` = 'suspended' AND `suspended_at` IS NOT NULL AND `revoked_at` IS NULL) OR (`status` = 'revoked' AND `revoked_at` IS NOT NULL)",
)
@Check('chk_clinic_memberships_authz_version', '`authz_version` >= 1')
export class ClinicMembership {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ type: 'int', unsigned: true, nullable: false })
  clinic_id: number;

  @Column({ type: 'int', unsigned: true, nullable: false })
  user_id: number;

  @Column({ type: 'varchar', length: 20, nullable: false })
  status: ClinicMembershipStatus;

  @Column({ type: 'int', unsigned: true, nullable: false, default: 1 })
  authz_version: number;

  @Column({ type: 'datetime', precision: 6, nullable: true })
  suspended_at: Date | null;

  @Column({ type: 'datetime', precision: 6, nullable: true })
  revoked_at: Date | null;

  @Column({
    type: 'datetime',
    precision: 6,
    nullable: false,
    default: () => 'CURRENT_TIMESTAMP(6)',
  })
  created_at: Date;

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
    foreignKeyConstraintName: 'fk_clinic_memberships_clinic_id',
  })
  clinic: Clinic;

  @ManyToOne(() => Usuario, {
    nullable: false,
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({
    name: 'user_id',
    foreignKeyConstraintName: 'fk_clinic_memberships_user_id',
  })
  user: Usuario;
}
