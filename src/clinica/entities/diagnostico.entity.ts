import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

export type DiagnosticoStatus = 'active' | 'resolved' | 'voided';

/** OD-006 V6 — Diagnóstico odontológico (migración 14). */
@Entity('diagnosticos')
@Index('uq_diagnosticos_clinic_id_id', ['clinic_id', 'id'], { unique: true })
@Index('idx_diagnosticos_paciente', ['clinic_id', 'paciente_id', 'status'])
export class Diagnostico {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true }) id: number;
  @Column({ type: 'int', unsigned: true }) clinic_id: number;
  @Column({ type: 'int', unsigned: true }) paciente_id: number;
  @Column({ type: 'int', unsigned: true }) profesional_id: number;
  @Column({ type: 'int', unsigned: true, nullable: true }) consulta_id:
    | number
    | null;
  @Column({ type: 'int', unsigned: true, nullable: true })
  odontograma_registro_id: number | null;
  @Column({ type: 'tinyint', unsigned: true, nullable: true }) pieza:
    | number
    | null;
  @Column({ type: 'char', length: 1, nullable: true }) superficie:
    | string
    | null;
  @Column({ type: 'varchar', length: 300 }) descripcion: string;
  @Column({ type: 'varchar', length: 10 }) status: DiagnosticoStatus;
  @Column({ type: 'varchar', length: 300, nullable: true }) status_reason:
    | string
    | null;
  @Column({ type: 'int', unsigned: true }) created_by: number;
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
