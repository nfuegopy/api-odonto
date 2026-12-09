import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

export const APPOINTMENT_STATUSES = [
  'scheduled',
  'confirmed',
  'cancelled',
  'attended',
  'no_show',
] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

/**
 * OD-006 V3 — Turno (migración 10): paciente y profesional de la MISMA clínica.
 * starts_at/ends_at en UTC. Sin superposición: lo garantiza AppointmentsService.
 */
@Entity('turnos')
@Index('uq_turnos_clinic_id_id', ['clinic_id', 'id'], { unique: true })
@Index('idx_turnos_profesional_inicio', [
  'clinic_id',
  'profesional_id',
  'starts_at',
])
@Index('idx_turnos_paciente_inicio', ['clinic_id', 'paciente_id', 'starts_at'])
@Index('idx_turnos_inicio', ['clinic_id', 'starts_at'])
export class Turno {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ type: 'int', unsigned: true })
  clinic_id: number;

  @Column({ type: 'int', unsigned: true })
  paciente_id: number;

  @Column({ type: 'int', unsigned: true })
  profesional_id: number;

  @Column({ type: 'datetime', precision: 6 })
  starts_at: Date;

  @Column({ type: 'datetime', precision: 6 })
  ends_at: Date;

  @Column({ type: 'varchar', length: 20 })
  status: AppointmentStatus;

  @Column({ type: 'varchar', length: 200, nullable: true })
  motivo: string | null;

  @Column({ type: 'varchar', length: 200, nullable: true })
  cancel_reason: string | null;

  @Column({ type: 'datetime', precision: 6, nullable: true })
  cancelled_at: Date | null;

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
