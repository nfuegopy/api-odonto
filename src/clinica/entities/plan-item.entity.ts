import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

export const ITEM_STATUSES = [
  'pending',
  'scheduled',
  'in_progress',
  'done',
  'cancelled',
] as const;
export type ItemStatus = (typeof ITEM_STATUSES)[number];

/** OD-006 V6 — Procedimiento de un plan (migración 14). */
@Entity('plan_items')
@Index('uq_plan_items_clinic_id_id', ['clinic_id', 'id'], { unique: true })
@Index('idx_plan_items_plan', ['clinic_id', 'plan_id', 'etapa', 'orden'])
@Index('idx_plan_items_procedure', ['procedure_id'])
export class PlanItem {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true }) id: number;
  @Column({ type: 'int', unsigned: true }) clinic_id: number;
  @Column({ type: 'int', unsigned: true }) plan_id: number;
  @Column({ type: 'int', unsigned: true, nullable: true }) procedure_id:
    | number
    | null;
  @Column({ type: 'int', unsigned: true, nullable: true }) clinic_procedure_id:
    | number
    | null;
  @Column({ type: 'json' })
  procedure_snapshot: {
    code: string;
    name: string;
    requires: string;
    result_finding_type_id: number | null;
    source: 'global' | 'custom' | 'override';
    legacy?: number;
  };
  @Column({ type: 'int', unsigned: true, nullable: true }) diagnostico_id:
    | number
    | null;
  @Column({ type: 'tinyint', unsigned: true, default: 1 }) etapa: number;
  @Column({ type: 'smallint', unsigned: true, default: 1 }) orden: number;
  @Column({ type: 'tinyint', unsigned: true, nullable: true }) pieza:
    | number
    | null;
  @Column({ type: 'char', length: 1, nullable: true }) superficie:
    | string
    | null;
  @Column({ type: 'bigint', unsigned: true }) precio_unitario: string;
  @Column({ type: 'smallint', unsigned: true, default: 1 }) cantidad: number;
  @Column({ type: 'bigint', unsigned: true }) subtotal: string;
  @Column({ type: 'varchar', length: 12 }) status: ItemStatus;
  @Column({ type: 'date', nullable: true }) fecha_prevista: string | null;
  @Column({ type: 'int', unsigned: true, nullable: true }) turno_id:
    | number
    | null;
  @Column({ type: 'int', unsigned: true, nullable: true }) consulta_id:
    | number
    | null;
  @Column({ type: 'int', unsigned: true, nullable: true }) profesional_id:
    | number
    | null;
  @Column({ type: 'datetime', precision: 6, nullable: true })
  realizado_at: Date | null;
  @Column({ type: 'int', unsigned: true, nullable: true })
  odontograma_registro_id: number | null;
  @Column({ type: 'text', nullable: true }) notas: string | null;
  @Column({ type: 'varchar', length: 300, nullable: true }) cancel_reason:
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
