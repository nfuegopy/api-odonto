import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

export const PATIENT_STATUSES = ['active', 'inactive'] as const;
export type PatientStatus = (typeof PATIENT_STATUSES)[number];

/**
 * OD-006 V2 — Rol paciente de una persona de clínica (migración 09). Sin cuenta de
 * acceso. Ficha única por clínica; responsable legal opcional de la misma clínica.
 */
@Entity('pacientes')
@Index('uq_pacientes_clinic_id_id', ['clinic_id', 'id'], { unique: true })
@Index('uq_pacientes_clinic_persona', ['clinic_id', 'persona_id'], {
  unique: true,
})
@Index('uq_pacientes_clinic_ficha', ['clinic_id', 'numero_ficha'], {
  unique: true,
})
@Index('idx_pacientes_responsable', ['clinic_id', 'responsable_persona_id'])
export class Paciente {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ type: 'int', unsigned: true })
  clinic_id: number;

  @Column({ type: 'int', unsigned: true })
  persona_id: number;

  @Column({ type: 'int', unsigned: true })
  numero_ficha: number;

  @Column({ type: 'varchar', length: 20 })
  status: PatientStatus;

  @Column({ type: 'int', unsigned: true, nullable: true })
  responsable_persona_id: number | null;

  @Column({ type: 'varchar', length: 40, nullable: true })
  responsable_relacion: string | null;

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
