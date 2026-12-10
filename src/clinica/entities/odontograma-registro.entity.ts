import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

export const SUPERFICIES = ['O', 'M', 'D', 'V', 'L'] as const;
export type Superficie = (typeof SUPERFICIES)[number];
export type RegistroEstado = 'active' | 'superseded' | 'corrected';

/**
 * OD-006 V5 — Registro del odontograma (migración 13). APPEND-ONLY: los datos del
 * hallazgo no se modifican; deja de estar vigente como superseded o corrected.
 */
@Entity('odontograma_registros')
@Index('uq_odontograma_registros_clinic_id_id', ['clinic_id', 'id'], {
  unique: true,
})
@Index('idx_odontograma_registros_paciente_pieza', [
  'clinic_id',
  'paciente_id',
  'pieza',
  'estado',
])
@Index('idx_odontograma_registros_finding', ['finding_type_id'])
export class OdontogramaRegistro {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true }) id: number;
  @Column({ type: 'int', unsigned: true }) clinic_id: number;
  @Column({ type: 'int', unsigned: true }) paciente_id: number;
  @Column({ type: 'tinyint', unsigned: true }) pieza: number;
  @Column({ type: 'char', length: 1, nullable: true })
  superficie: Superficie | null;
  @Column({ type: 'int', unsigned: true }) finding_type_id: number;
  @Column({ type: 'varchar', length: 12 }) estado: RegistroEstado;
  @Column({ type: 'varchar', length: 500, nullable: true }) nota: string | null;
  @Column({ type: 'int', unsigned: true }) profesional_id: number;
  @Column({ type: 'int', unsigned: true, nullable: true }) consulta_id:
    | number
    | null;
  @Column({ type: 'datetime', precision: 6 }) registrado_at: Date;
  @Column({ type: 'int', unsigned: true, nullable: true }) superseded_by_id:
    | number
    | null;
  @Column({ type: 'datetime', precision: 6, nullable: true })
  cerrado_at: Date | null;
  @Column({ type: 'int', unsigned: true, nullable: true }) cerrado_by:
    | number
    | null;
  @Column({ type: 'varchar', length: 300, nullable: true }) motivo_cierre:
    | string
    | null;
  @Column({ type: 'int', unsigned: true }) created_by: number;
  @Column({
    type: 'datetime',
    precision: 6,
    default: () => 'CURRENT_TIMESTAMP(6)',
  })
  created_at: Date;
}
