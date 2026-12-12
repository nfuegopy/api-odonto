import {
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Clinic } from './clinic.entity';
import { ClinicMembership } from './clinic-membership.entity';

export const CLINIC_EMPLOYEE_STATUSES = ['active', 'inactive'] as const;
export type ClinicEmployeeStatus = (typeof CLINIC_EMPLOYEE_STATUSES)[number];

/**
 * OD-006-G07 — Empleado: vínculo laboral local de una clínica (solo esquema).
 *
 * - clinic_id NOT NULL (FK a clinics) aunque membership_id sea opcional (D-G07-18).
 * - membership_id NULL = empleado sin cuenta de acceso. Con valor, la FK compuesta
 *   (clinic_id, membership_id) -> clinic_memberships(clinic_id, id) exige una
 *   membresía de la MISMA clínica. Con NULL, MySQL no evalúa la FK (D-G07-19).
 * - employee_code único dentro de la clínica (no global); display_name se conserva
 *   por compatibilidad. Desde la migración 15, persona_id nullable vincula al empleado
 *   con clinic_personas de la misma clínica mediante FK compuesta (clinic_id, persona_id).
 *   UNIQUE(clinic_id, persona_id) evita duplicar la identidad civil dentro de la clínica.
 * - status ∈ {active, inactive}, NOT NULL SIN default (R-L3-15). Es independiente de
 *   la membresía y de los permisos (R-L3-05): el empleo no concede ni quita acceso.
 * - Sin rol implícito, sin email ni password propios.
 */
@Entity('clinic_employees')
@Index(
  'uq_clinic_employees_clinic_employee_code',
  ['clinic_id', 'employee_code'],
  { unique: true },
)
@Index(
  'uq_clinic_employees_clinic_membership',
  ['clinic_id', 'membership_id'],
  {
    unique: true,
  },
)
@Index('uq_clinic_employees_clinic_id_id', ['clinic_id', 'id'], {
  unique: true,
})
@Index('uq_clinic_employees_clinic_persona', ['clinic_id', 'persona_id'], {
  unique: true,
})
@Check('chk_clinic_employees_status', "`status` IN ('active', 'inactive')")
export class ClinicEmployee {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ type: 'int', unsigned: true, nullable: false })
  clinic_id: number;

  @Column({ type: 'int', unsigned: true, nullable: true })
  persona_id: number | null;

  @Column({ type: 'int', unsigned: true, nullable: true })
  membership_id: number | null;

  @Column({ type: 'varchar', length: 64, nullable: false })
  employee_code: string;

  @Column({ type: 'varchar', length: 150, nullable: false })
  display_name: string;

  @Column({ type: 'varchar', length: 20, nullable: false })
  status: ClinicEmployeeStatus;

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
    foreignKeyConstraintName: 'fk_clinic_employees_clinic_id',
  })
  clinic: Clinic;

  @ManyToOne(() => ClinicMembership, {
    nullable: true,
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn([
    {
      name: 'clinic_id',
      referencedColumnName: 'clinic_id',
      foreignKeyConstraintName: 'fk_clinic_employees_membership',
    },
    { name: 'membership_id', referencedColumnName: 'id' },
  ])
  membership: ClinicMembership | null;
}
