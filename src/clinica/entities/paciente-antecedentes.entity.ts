import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { jsonColumnTransformer } from '../../database/json-transformer';

/** Catálogo fijo de condiciones relevantes para la atención odontológica. */
export const CONDICIONES_ODONTOLOGICAS = [
  'diabetes',
  'hipertension',
  'cardiopatia',
  'anticoagulantes',
  'coagulopatia',
  'embarazo',
  'asma',
  'epilepsia',
  'alergia_anestesia',
  'alergia_penicilina',
  'inmunosupresion',
  'bifosfonatos',
  'fumador',
] as const;

/**
 * OD-006 V4 — Antecedentes médicos odontológicos del paciente (migración 12). Uno por
 * paciente y clínica. Dato clínico (N5): solo con clinic.records.read/write.
 */
@Entity('paciente_antecedentes')
@Index('uq_paciente_antecedentes_clinic_id_id', ['clinic_id', 'id'], {
  unique: true,
})
@Index('uq_paciente_antecedentes_paciente', ['clinic_id', 'paciente_id'], {
  unique: true,
})
export class PacienteAntecedentes {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ type: 'int', unsigned: true })
  clinic_id: number;

  @Column({ type: 'int', unsigned: true })
  paciente_id: number;

  @Column({ type: 'json', transformer: jsonColumnTransformer })
  condiciones: string[];

  @Column({ type: 'text', nullable: true })
  alergias: string | null;

  @Column({ type: 'text', nullable: true })
  medicacion: string | null;

  @Column({ type: 'text', nullable: true })
  otros: string | null;

  @Column({ type: 'int', unsigned: true })
  updated_by: number;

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
