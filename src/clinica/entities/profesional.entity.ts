import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

export const PROFESSIONAL_STATUSES = ['active', 'inactive'] as const;
export type ProfessionalStatus = (typeof PROFESSIONAL_STATUSES)[number];

/**
 * OD-006 V2 — Rol profesional de una persona de clínica (migración 09). Matrícula y
 * especialidad separadas de la persona. membership_id opcional = cuenta de acceso de
 * la MISMA clínica; la especialidad nunca concede permisos.
 */
@Entity('profesionales')
@Index('uq_profesionales_clinic_id_id', ['clinic_id', 'id'], { unique: true })
@Index('uq_profesionales_clinic_persona', ['clinic_id', 'persona_id'], {
  unique: true,
})
@Index('uq_profesionales_clinic_matricula', ['clinic_id', 'matricula'], {
  unique: true,
})
@Index('uq_profesionales_clinic_membership', ['clinic_id', 'membership_id'], {
  unique: true,
})
export class Profesional {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ type: 'int', unsigned: true })
  clinic_id: number;

  @Column({ type: 'int', unsigned: true })
  persona_id: number;

  @Column({ type: 'varchar', length: 50, nullable: true })
  matricula: string | null;

  @Column({ type: 'varchar', length: 60 })
  especialidad: string;

  @Column({ type: 'int', unsigned: true, nullable: true })
  membership_id: number | null;

  @Column({ type: 'varchar', length: 20 })
  status: ProfessionalStatus;

  @Column({ type: 'int', unsigned: true })
  created_by: number;

  @Column({
    type: 'datetime',
    precision: 6,
    default: () => 'CURRENT_TIMESTAMP(6)',
  })
  created_at: Date;

  @Column({
    type: 'datetime',
    precision: 6,
    default: () => 'CURRENT_TIMESTAMP(6)',
    onUpdate: 'CURRENT_TIMESTAMP(6)',
  })
  updated_at: Date;
}
