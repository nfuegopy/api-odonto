import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { jsonColumnTransformer } from '../../database/json-transformer';

export type PlanEvento =
  | 'proposed'
  | 'accepted'
  | 'rejected'
  | 'modified'
  | 'cancelled'
  | 'completed';

/** OD-006 V6 — Instantánea inmutable del plan y su presupuesto (migración 14). */
@Entity('plan_versiones')
@Index('uq_plan_versiones_clinic_id_id', ['clinic_id', 'id'], { unique: true })
@Index('uq_plan_versiones_plan_version', ['clinic_id', 'plan_id', 'version'], {
  unique: true,
})
export class PlanVersion {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true }) id: number;
  @Column({ type: 'int', unsigned: true }) clinic_id: number;
  @Column({ type: 'int', unsigned: true }) plan_id: number;
  @Column({ type: 'int', unsigned: true }) version: number;
  @Column({ type: 'varchar', length: 20 }) evento: PlanEvento;
  @Column({ type: 'varchar', length: 300, nullable: true }) motivo:
    | string
    | null;
  @Column({ type: 'json', transformer: jsonColumnTransformer })
  snapshot: unknown;
  @Column({ type: 'bigint', unsigned: true }) total: string;
  @Column({ type: 'int', unsigned: true }) created_by: number;
  @Column({
    type: 'datetime',
    precision: 6,
    default: () => 'CURRENT_TIMESTAMP(6)',
  })
  created_at: Date;
}
