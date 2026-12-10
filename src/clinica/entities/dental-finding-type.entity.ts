import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/** OD-006 V5 — Catálogo global y extensible de hallazgos del odontograma (migración 13). */
@Entity('dental_finding_types')
@Index('uq_dental_finding_types_code', ['code'], { unique: true })
export class DentalFindingType {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true }) id: number;
  @Column({ type: 'varchar', length: 40 }) code: string;
  @Column({ type: 'varchar', length: 100 }) name: string;
  @Column({ type: 'varchar', length: 10 }) applies_to:
    | 'tooth'
    | 'surface'
    | 'both';
  @Column({ type: 'varchar', length: 20 }) category: string;
  @Column({ type: 'char', length: 7 }) color: string;
  @Column({ type: 'tinyint', width: 1, default: 0 }) is_absence: boolean;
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
