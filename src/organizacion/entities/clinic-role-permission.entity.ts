import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { ClinicPermission } from './clinic-permission.entity';
import { ClinicRole } from './clinic-role.entity';

/**
 * OD-006-G06 — Asignación permiso ↔ rol de clínica (solo esquema).
 *
 * - UNIQUE(role_id, permission_id); FKs RESTRICT/RESTRICT solo hacia los catálogos
 *   clínicos: no admiten platform_roles, usuarios ni la tabla legacy `roles`.
 * - Sin columna de estado: asignación de catálogo administrada por seeds (G11);
 *   quitar un permiso = borrar la fila de forma controlada. Solo created_at.
 * - Cero filas desde la migración (staff_future queda sin permisos).
 */
@Entity('clinic_role_permissions')
@Index(
  'uq_clinic_role_permissions_role_permission',
  ['role_id', 'permission_id'],
  { unique: true },
)
@Index('idx_clinic_role_permissions_permission_id', ['permission_id'])
export class ClinicRolePermission {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ type: 'int', unsigned: true, nullable: false })
  role_id: number;

  @Column({ type: 'int', unsigned: true, nullable: false })
  permission_id: number;

  @Column({
    type: 'datetime',
    precision: 6,
    nullable: false,
    default: () => 'CURRENT_TIMESTAMP(6)',
  })
  created_at: Date;

  @ManyToOne(() => ClinicRole, {
    nullable: false,
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({
    name: 'role_id',
    foreignKeyConstraintName: 'fk_clinic_role_permissions_role_id',
  })
  role: ClinicRole;

  @ManyToOne(() => ClinicPermission, {
    nullable: false,
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({
    name: 'permission_id',
    foreignKeyConstraintName: 'fk_clinic_role_permissions_permission_id',
  })
  permission: ClinicPermission;
}
