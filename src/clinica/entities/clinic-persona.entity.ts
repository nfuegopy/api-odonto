import { Ciudad } from '../../referenciales/geograficos/ciudad/entities/ciudad.entity';
import {
  ManyToOne,
  JoinColumn,
  Column,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

export const PERSONA_STATUSES = ['active', 'inactive'] as const;
export type PersonaStatus = (typeof PERSONA_STATUSES)[number];
export const DOCUMENT_TYPES = [
  'ci',
  'pasaporte',
  'extranjero',
  'otro',
] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

/**
 * OD-006 V2 — Persona de clínica (migración 09). Identidad civil dentro de UNA clínica;
 * independiente de la tabla global `personas` y de `usuarios`. Sin datos clínicos.
 * Toda referencia es compuesta (clinic_id, persona_id).
 */
@Entity('clinic_personas')
@Index('uq_clinic_personas_clinic_id_id', ['clinic_id', 'id'], { unique: true })
@Index(
  'uq_clinic_personas_documento',
  ['clinic_id', 'documento_tipo', 'documento_numero'],
  { unique: true },
)
@Index('idx_clinic_personas_nombre', ['clinic_id', 'apellido', 'nombre'])
@Index('idx_clinic_personas_documento_numero', [
  'clinic_id',
  'documento_numero',
])
export class ClinicPersona {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ type: 'int', unsigned: true })
  clinic_id: number;

  @Column({ type: 'varchar', length: 100 })
  nombre: string;

  @Column({ type: 'varchar', length: 100 })
  apellido: string;

  @Column({ type: 'varchar', length: 20, nullable: true })
  documento_tipo: DocumentType | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  documento_numero: string | null;

  @Column({ type: 'date', nullable: true })
  fecha_nacimiento: string | null;

  @Column({ type: 'varchar', length: 30, nullable: true })
  telefono: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  email: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  direccion: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  ciudad: string | null;

  @Column({ type: 'int', unsigned: true, nullable: true })
  ciudad_id: number | null;

  @ManyToOne(() => Ciudad, {
    nullable: true,
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({ name: 'ciudad_id' })
  ciudadCatalogo?: Ciudad | null;

  @Column({ type: 'varchar', length: 20 })
  status: PersonaStatus;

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
