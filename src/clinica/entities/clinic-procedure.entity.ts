import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * Migración 18 — Procedimientos y precios por clínica.
 * - `procedure_id IS NULL`: procedimiento exclusivo de la clínica.
 * - `procedure_id IS NOT NULL`: override (precio/nombre/estado) de un procedimiento global.
 * - `result_finding_type_id` apunta siempre al catálogo global `dental_finding_types`.
 */
@Entity('clinic_procedures')
@Index('uq_clinic_procedures_clinic_id_id', ['clinic_id', 'id'], {
  unique: true,
})
@Index('uq_clinic_procedures_clinic_code', ['clinic_id', 'code'], {
  unique: true,
})
@Index('uq_clinic_procedures_clinic_override', ['clinic_id', 'procedure_id'], {
  unique: true,
})
@Index('idx_clinic_procedures_result_finding', ['result_finding_type_id'])
export class ClinicProcedure {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ type: 'int', unsigned: true })
  clinic_id: number;

  @Column({ type: 'int', unsigned: true, nullable: true })
  procedure_id: number | null;

  @Column({ type: 'varchar', length: 40 })
  code: string;

  @Column({ type: 'varchar', length: 150 })
  name: string;

  @Column({ type: 'varchar', length: 10 })
  requires: 'none' | 'tooth' | 'surface';

  @Column({ type: 'bigint', unsigned: true, default: 0 })
  default_price: string;

  @Column({ type: 'int', unsigned: true, nullable: true })
  result_finding_type_id: number | null;

  @Column({ type: 'tinyint', width: 1, default: 1 })
  active: boolean;

  @Column({ type: 'smallint', unsigned: true, default: 100 })
  sort_order: number;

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
