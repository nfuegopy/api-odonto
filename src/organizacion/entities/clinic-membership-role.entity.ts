import {
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import { ClinicMembership } from './clinic-membership.entity';
import { ClinicRole } from './clinic-role.entity';

export const CLINIC_MEMBERSHIP_ROLE_STATUSES = ['active', 'revoked'] as const;
export type ClinicMembershipRoleStatus =
  (typeof CLINIC_MEMBERSHIP_ROLE_STATUSES)[number];

/**
 * OD-006-G07 — Rol de clínica asignado a una membresía (multirrol, solo esquema).
 *
 * - PK compuesta (clinic_id, membership_id, clinic_role_id): una fila por asignación
 *   lógica. Revocar y volver a otorgar reutiliza la fila; el historial va a
 *   security_events (G08).
 * - FK compuesta (clinic_id, membership_id) -> clinic_memberships(clinic_id, id): la
 *   asignación pertenece siempre a la clínica de su membresía.
 * - FK clinic_role_id -> clinic_roles(id), catálogo GLOBAL de ámbito clínico; nunca
 *   platform_roles.
 * - status ∈ {active, revoked}, NOT NULL SIN default (R-L3-15); revoked_at coherente.
 * - Sin version propia: todo cambio incrementa clinic_memberships.authz_version (servicio).
 * - El esquema no impide asignar staff_future ni otorgar roles a membresías no activas:
 *   eso corresponde a G11 y a los servicios.
 */
@Entity('clinic_membership_roles')
@Index('idx_clinic_membership_roles_clinic_role_id', ['clinic_role_id'])
@Check(
  'chk_clinic_membership_roles_status',
  "`status` IN ('active', 'revoked')",
)
@Check(
  'chk_clinic_membership_roles_revocation',
  "(`status` = 'active' AND `revoked_at` IS NULL) OR (`status` = 'revoked' AND `revoked_at` IS NOT NULL)",
)
export class ClinicMembershipRole {
  @PrimaryColumn({ type: 'int', unsigned: true })
  clinic_id: number;

  @PrimaryColumn({ type: 'int', unsigned: true })
  membership_id: number;

  @PrimaryColumn({ type: 'int', unsigned: true })
  clinic_role_id: number;

  @Column({ type: 'varchar', length: 20, nullable: false })
  status: ClinicMembershipRoleStatus;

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

  @ManyToOne(() => ClinicMembership, {
    nullable: false,
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn([
    {
      name: 'clinic_id',
      referencedColumnName: 'clinic_id',
      foreignKeyConstraintName: 'fk_clinic_membership_roles_membership',
    },
    { name: 'membership_id', referencedColumnName: 'id' },
  ])
  membership: ClinicMembership;

  @ManyToOne(() => ClinicRole, {
    nullable: false,
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({
    name: 'clinic_role_id',
    foreignKeyConstraintName: 'fk_clinic_membership_roles_clinic_role_id',
  })
  role: ClinicRole;
}
