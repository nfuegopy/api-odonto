import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * OD-006-G06 — Catálogo GLOBAL de permisos de ámbito clínico (solo esquema).
 *
 * - Sin clinic_id y sin filas desde la migración: el catálogo definitivo de
 *   permisos odontológicos NO está aprobado y se definirá en G11.
 * - Códigos insensibles a mayúsculas (utf8mb4_unicode_ci); oficiales en minúsculas (R-L3-12).
 */
@Entity('clinic_permissions')
export class ClinicPermission {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Index('uq_clinic_permissions_code', { unique: true })
  @Column({ type: 'varchar', length: 100, nullable: false })
  code: string;

  @Column({ type: 'varchar', length: 150, nullable: false })
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({
    type: 'datetime',
    precision: 6,
    nullable: false,
    default: () => 'CURRENT_TIMESTAMP(6)',
  })
  created_at: Date;

  @Column({
    type: 'datetime',
    precision: 6,
    nullable: false,
    default: () => 'CURRENT_TIMESTAMP(6)',
    onUpdate: 'CURRENT_TIMESTAMP(6)',
  })
  updated_at: Date;
}
