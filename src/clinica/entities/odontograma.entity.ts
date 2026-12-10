import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

export const DENTICIONES = ['permanente', 'temporal', 'mixta'] as const;
export type Denticion = (typeof DENTICIONES)[number];

/** OD-006 V5 — Odontograma del paciente (migración 13); ancla de bloqueo. */
@Entity('odontogramas')
@Index('uq_odontogramas_clinic_id_id', ['clinic_id', 'id'], { unique: true })
@Index('uq_odontogramas_paciente', ['clinic_id', 'paciente_id'], {
  unique: true,
})
export class Odontograma {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true }) id: number;
  @Column({ type: 'int', unsigned: true }) clinic_id: number;
  @Column({ type: 'int', unsigned: true }) paciente_id: number;
  @Column({ type: 'varchar', length: 12 }) denticion: Denticion;
  @Column({ type: 'int', unsigned: true }) updated_by: number;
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
