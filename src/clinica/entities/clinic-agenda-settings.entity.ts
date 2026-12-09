import { Column, Entity, PrimaryColumn } from 'typeorm';

/**
 * OD-006 V3b — Configuración de agenda por clínica (migración 11). Sin fila rige el
 * valor por defecto de ScheduleService (30 min, paso 15, UTC-3).
 */
@Entity('clinic_agenda_settings')
export class ClinicAgendaSettings {
  @PrimaryColumn({ type: 'int', unsigned: true })
  clinic_id: number;

  @Column({ type: 'smallint', unsigned: true })
  default_duration_min: number;

  @Column({ type: 'smallint', unsigned: true })
  slot_step_min: number;

  @Column({ type: 'smallint' })
  utc_offset_min: number;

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
