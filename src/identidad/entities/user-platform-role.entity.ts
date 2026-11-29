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
import { PlatformRole } from './platform-role.entity';

export const PLATFORM_ROLE_ASSIGNMENT_STATUSES = ['active', 'revoked'] as const;
export type PlatformRoleAssignmentStatus =
  (typeof PLATFORM_ROLE_ASSIGNMENT_STATUSES)[number];

/**
 * OD-006-G05 — Asignación de un rol de plataforma a un usuario (solo esquema).
 *
 * - Una fila por asignación lógica: UNIQUE(user_id, role_id). La reactivación
 *   (revoked -> active) es una operación explícita y auditada sobre la MISMA fila;
 *   el historial vive en security_events (G08), nunca en filas duplicadas.
 * - status ∈ {active, revoked}; revoked_at coherente con el estado (CHECK NULL-safe).
 * - version >= 1: se incrementa en cada cambio de la asignación. El servicio
 *   posterior incrementará también usuarios.authz_version (R-L3-07); este ticket
 *   NO toca Usuario ni servicios.
 * - FKs RESTRICT/RESTRICT hacia usuarios y platform_roles. Ninguna relación con
 *   clínicas, membresías ni con la tabla legacy `roles`: sin acceso clínico implícito.
 * - Cero asignaciones desde migraciones o seeds.
 * - Decisiones: docs/OD_006_DECISIONES_L3.md (R-L3-06, R-L3-07, R-L3-08b).
 */
@Entity('user_platform_roles')
@Index('uq_user_platform_roles_user_role', ['user_id', 'role_id'], {
  unique: true,
})
@Index('idx_user_platform_roles_role_id', ['role_id'])
@Check('chk_user_platform_roles_status', "`status` IN ('active', 'revoked')")
@Check(
  'chk_user_platform_roles_revocation',
  "(`status` = 'active' AND `revoked_at` IS NULL) OR (`status` = 'revoked' AND `revoked_at` IS NOT NULL)",
)
@Check('chk_user_platform_roles_version', '`version` >= 1')
export class UserPlatformRole {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ type: 'int', unsigned: true, nullable: false })
  user_id: number;

  @Column({ type: 'int', unsigned: true, nullable: false })
  role_id: number;

  @Column({ type: 'varchar', length: 20, nullable: false, default: 'active' })
  status: PlatformRoleAssignmentStatus;

  @Column({ type: 'datetime', precision: 6, nullable: true })
  revoked_at: Date | null;

  @Column({ type: 'int', unsigned: true, nullable: false, default: 1 })
  version: number;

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

  @ManyToOne(() => Usuario, {
    nullable: false,
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({
    name: 'user_id',
    foreignKeyConstraintName: 'fk_user_platform_roles_user_id',
  })
  user: Usuario;

  @ManyToOne(() => PlatformRole, {
    nullable: false,
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({
    name: 'role_id',
    foreignKeyConstraintName: 'fk_user_platform_roles_role_id',
  })
  role: PlatformRole;
}
