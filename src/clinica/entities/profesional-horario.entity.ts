import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * OD-006 V3b — Bloque semanal de atención de un profesional (migración 11).
 * dia_semana ISO (1=lunes … 7=domingo); horas locales de la clínica 'HH:MM:SS'.
 */
@Entity('profesional_horarios')
@Index('uq_profesional_horarios_clinic_id_id', ['clinic_id', 'id'], {
  unique: true,
})
@Index('idx_profesional_horarios_profesional_dia', [
  'clinic_id',
  'profesional_id',
  'dia_semana',
])
export class ProfesionalHorario {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ type: 'int', unsigned: true })
  clinic_id: number;

  @Column({ type: 'int', unsigned: true })
  profesional_id: number;

  @Column({ type: 'tinyint', unsigned: true })
  dia_semana: number;

  @Column({ type: 'time' })
  hora_inicio: string;

  @Column({ type: 'time' })
  hora_fin: string;

  @Column({ type: 'int', unsigned: true })
  created_by: number;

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
