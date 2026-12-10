import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

export const PLAN_STATUSES = [
  'draft',
  'proposed',
  'accepted',
  'rejected',
  'in_progress',
  'completed',
  'cancelled',
] as const;
export type PlanStatus = (typeof PLAN_STATUSES)[number];

/** OD-006 V6 — Plan de tratamiento y presupuesto clínico (migración 14). No es facturación. */
@Entity('planes_tratamiento')
@Index('uq_planes_tratamiento_clinic_id_id', ['clinic_id', 'id'], {
  unique: true,
})
@Index('idx_planes_tratamiento_paciente', [
  'clinic_id',
  'paciente_id',
  'status',
])
export class PlanTratamiento {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true }) id: number;
  @Column({ type: 'int', unsigned: true }) clinic_id: number;
  @Column({ type: 'int', unsigned: true }) paciente_id: number;
  @Column({ type: 'int', unsigned: true }) profesional_id: number;
  @Column({ type: 'varchar', length: 150 }) titulo: string;
  @Column({ type: 'text', nullable: true }) observaciones: string | null;
  @Column({ type: 'varchar', length: 12 }) status: PlanStatus;
  @Column({ type: 'int', unsigned: true, default: 1 }) version: number;
  @Column({ type: 'char', length: 3, default: 'PYG' }) moneda: string;
  @Column({ type: 'bigint', unsigned: true, default: 0 }) subtotal: string;
  @Column({ type: 'bigint', unsigned: true, default: 0 }) descuento: string;
  @Column({ type: 'varchar', length: 300, nullable: true }) descuento_motivo:
    | string
    | null;
  @Column({ type: 'bigint', unsigned: true, default: 0 }) total: string;
  @Column({ type: 'datetime', precision: 6, nullable: true })
  decision_at: Date | null;
  @Column({ type: 'varchar', length: 300, nullable: true }) decision_nota:
    | string
    | null;
  @Column({ type: 'int', unsigned: true }) created_by: number;
  @Column({ type: 'int', unsigned: true, nullable: true }) updated_by:
    | number
    | null;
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
