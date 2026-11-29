import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * OD-006-G06 — Catálogo GLOBAL de roles de ámbito clínico (solo esquema).
 *
 * - Sin clinic_id: el rol se aplica a una clínica concreta en G07
 *   (clinic_membership_roles con clinic_id). Distinto de platform_roles (G05) y de
 *   la tabla legacy `roles`; ninguna FK admite roles de plataforma.
 * - Cero filas desde la migración. Códigos previstos para el seed G11:
 *   clinic_admin, dentist, staff_future (reservado SIN permisos, R-L3-09). La
 *   protección efectiva de staff_future corresponde a G11 y a los servicios.
 * - Códigos insensibles a mayúsculas (utf8mb4_unicode_ci); oficiales en minúsculas (R-L3-12).
 */
@Entity('clinic_roles')
export class ClinicRole {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Index('uq_clinic_roles_code', { unique: true })
  @Column({ type: 'varchar', length: 64, nullable: false })
  code: string;

  @Column({ type: 'varchar', length: 100, nullable: false })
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
