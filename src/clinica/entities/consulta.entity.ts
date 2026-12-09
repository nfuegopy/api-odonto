import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

export const CONSULTA_STATUSES = [
  'in_progress',
  'completed',
  'voided',
] as const;
export type ConsultaStatus = (typeof CONSULTA_STATUSES)[number];

/**
 * OD-006 V4 — Consulta odontológica (migración 12): paciente + profesional responsable
 * de la MISMA clínica, turno opcional. Completada = inmutable; anulación con motivo.
 */
@Entity('consultas')
@Index('uq_consultas_clinic_id_id', ['clinic_id', 'id'], { unique: true })
@Index('uq_consultas_turno', ['clinic_id', 'turno_id'], { unique: true })
@Index('idx_consultas_paciente_fecha', [
  'clinic_id',
  'paciente_id',
  'fecha_atencion',
])
@Index('idx_consultas_profesional_fecha', [
  'clinic_id',
  'profesional_id',
  'fecha_atencion',
])
export class Consulta {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ type: 'int', unsigned: true })
  clinic_id: number;

  @Column({ type: 'int', unsigned: true })
  paciente_id: number;

  @Column({ type: 'int', unsigned: true })
  profesional_id: number;

  @Column({ type: 'int', unsigned: true, nullable: true })
  turno_id: number | null;

  @Column({ type: 'datetime', precision: 6 })
  fecha_atencion: Date;

  @Column({ type: 'varchar', length: 300 })
  motivo: string;

  @Column({ type: 'text', nullable: true })
  evolucion: string | null;

  @Column({ type: 'text', nullable: true })
  observaciones: string | null;

  @Column({ type: 'varchar', length: 20 })
  status: ConsultaStatus;

  @Column({ type: 'datetime', precision: 6, nullable: true })
  completed_at: Date | null;

  @Column({ type: 'datetime', precision: 6, nullable: true })
  voided_at: Date | null;

  @Column({ type: 'varchar', length: 300, nullable: true })
  void_reason: string | null;

  @Column({ type: 'int', unsigned: true })
  created_by: number;

  @Column({ type: 'int', unsigned: true, nullable: true })
  updated_by: number | null;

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
