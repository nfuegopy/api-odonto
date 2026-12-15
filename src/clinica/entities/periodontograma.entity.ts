import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

export const PERIO_ESTADOS = ['draft', 'final', 'voided'] as const;
export type PerioEstado = (typeof PERIO_ESTADOS)[number];
export const PERIO_ESTADOS_PIEZA = ['presente', 'ausente', 'implante'] as const;
export type PerioEstadoPieza = (typeof PERIO_ESTADOS_PIEZA)[number];
/** Mesial, centro y distal, por vestibular (V) y por lingual o palatino (L). */
export const PERIO_SITIOS = ['MV', 'V', 'DV', 'ML', 'L', 'DL'] as const;
export type PerioSitio = (typeof PERIO_SITIOS)[number];

/** Evaluación periodontal (migración 22). Finalizada = inmutable; se anula con motivo. */
@Entity('periodontogramas')
@Index('uq_periodontogramas_clinic_id_id', ['clinic_id', 'id'], {
  unique: true,
})
@Index('idx_periodontogramas_paciente_fecha', [
  'clinic_id',
  'paciente_id',
  'evaluado_at',
])
export class Periodontograma {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ type: 'int', unsigned: true })
  clinic_id: number;

  @Column({ type: 'int', unsigned: true })
  paciente_id: number;

  @Column({ type: 'int', unsigned: true })
  profesional_id: number;

  @Column({ type: 'int', unsigned: true, nullable: true })
  consulta_id: number | null;

  @Column({ type: 'datetime', precision: 6 })
  evaluado_at: Date;

  @Column({ type: 'varchar', length: 12 })
  estado: PerioEstado;

  @Column({ type: 'text', nullable: true })
  observaciones: string | null;

  /** Control de concurrencia: cada cambio la incrementa. */
  @Column({ type: 'int', unsigned: true, default: 1 })
  version: number;

  @Column({ type: 'datetime', precision: 6, nullable: true })
  finalizado_at: Date | null;

  @Column({ type: 'int', unsigned: true, nullable: true })
  finalizado_by: number | null;

  @Column({ type: 'datetime', precision: 6, nullable: true })
  anulado_at: Date | null;

  @Column({ type: 'int', unsigned: true, nullable: true })
  anulado_by: number | null;

  @Column({ type: 'varchar', length: 300, nullable: true })
  motivo_anulacion: string | null;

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

@Entity('periodontograma_piezas')
@Index(
  'uq_periodontograma_piezas',
  ['clinic_id', 'periodontograma_id', 'pieza'],
  { unique: true },
)
export class PeriodontogramaPieza {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ type: 'int', unsigned: true })
  clinic_id: number;

  @Column({ type: 'int', unsigned: true })
  periodontograma_id: number;

  @Column({ type: 'tinyint', unsigned: true })
  pieza: number;

  @Column({ type: 'varchar', length: 10 })
  estado: PerioEstadoPieza;

  @Column({ type: 'tinyint', unsigned: true, nullable: true })
  movilidad: number | null;

  @Column({ type: 'tinyint', unsigned: true, nullable: true })
  furca_v: number | null;

  @Column({ type: 'tinyint', unsigned: true, nullable: true })
  furca_l: number | null;

  @Column({ type: 'tinyint', unsigned: true, nullable: true })
  furca_m: number | null;

  @Column({ type: 'tinyint', unsigned: true, nullable: true })
  furca_d: number | null;

  @Column({ type: 'varchar', length: 300, nullable: true })
  nota: string | null;
}

/** NULL = no registrado. 0 = medido (o hallazgo evaluado y ausente). */
@Entity('periodontograma_sitios')
@Index(
  'uq_periodontograma_sitios',
  ['clinic_id', 'periodontograma_id', 'pieza', 'sitio'],
  { unique: true },
)
export class PeriodontogramaSitio {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ type: 'int', unsigned: true })
  clinic_id: number;

  @Column({ type: 'int', unsigned: true })
  periodontograma_id: number;

  @Column({ type: 'tinyint', unsigned: true })
  pieza: number;

  @Column({ type: 'char', length: 2 })
  sitio: PerioSitio;

  @Column({ type: 'tinyint', unsigned: true, nullable: true })
  sondaje: number | null;

  @Column({ type: 'tinyint', nullable: true })
  recesion: number | null;

  @Column({ type: 'tinyint', nullable: true })
  sangrado: number | null;

  @Column({ type: 'tinyint', nullable: true })
  placa: number | null;

  @Column({ type: 'tinyint', nullable: true })
  supuracion: number | null;
}
