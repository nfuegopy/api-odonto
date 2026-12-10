import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/** OD-006 V6 — Catálogo global configurable de procedimientos (migración 14). */
@Entity('procedure_catalog')
@Index('uq_procedure_catalog_code', ['code'], { unique: true })
export class ProcedureCatalog {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true }) id: number;
  @Column({ type: 'varchar', length: 40 }) code: string;
  @Column({ type: 'varchar', length: 150 }) name: string;
  @Column({ type: 'varchar', length: 10 }) requires:
    | 'none'
    | 'tooth'
    | 'surface';
  @Column({ type: 'bigint', unsigned: true, default: 0 }) default_price: string;
  @Column({ type: 'int', unsigned: true, nullable: true })
  result_finding_type_id: number | null;
  @Column({ type: 'tinyint', width: 1, default: 1 }) active: boolean;
  @Column({ type: 'smallint', unsigned: true, default: 100 })
  sort_order: number;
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
