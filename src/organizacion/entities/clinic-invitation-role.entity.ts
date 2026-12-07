import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import { ClinicInvitation } from './clinic-invitation.entity';
import { ClinicRole } from './clinic-role.entity';

/**
 * OD-006-G08b — Rol de clínica incluido en una invitación (multirrol, solo esquema).
 *
 * - PK (clinic_id, invitation_id, clinic_role_id).
 * - FK compuesta (clinic_id, invitation_id) -> clinic_invitations(clinic_id, id): el rol
 *   pertenece siempre a la clínica de su invitación.
 * - FK clinic_role_id -> clinic_roles(id); nunca platform_roles.
 * - Inmutable: los roles se fijan al emitir y la aceptación activa exactamente estos.
 */
@Entity('clinic_invitation_roles')
@Index('idx_clinic_invitation_roles_clinic_role_id', ['clinic_role_id'])
export class ClinicInvitationRole {
  @PrimaryColumn({ type: 'int', unsigned: true })
  clinic_id: number;

  @PrimaryColumn({ type: 'int', unsigned: true })
  invitation_id: number;

  @PrimaryColumn({ type: 'int', unsigned: true })
  clinic_role_id: number;

  @Column({
    type: 'datetime',
    precision: 6,
    nullable: false,
    default: () => 'CURRENT_TIMESTAMP(6)',
  })
  created_at: Date;

  @ManyToOne(() => ClinicInvitation, {
    nullable: false,
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn([
    {
      name: 'clinic_id',
      referencedColumnName: 'clinic_id',
      foreignKeyConstraintName: 'fk_clinic_invitation_roles_invitation',
    },
    { name: 'invitation_id', referencedColumnName: 'id' },
  ])
  invitation: ClinicInvitation;

  @ManyToOne(() => ClinicRole, {
    nullable: false,
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({
    name: 'clinic_role_id',
    foreignKeyConstraintName: 'fk_clinic_invitation_roles_clinic_role_id',
  })
  role: ClinicRole;
}
