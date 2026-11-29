import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * OD-006-G05 — Catálogo de roles de PLATAFORMA (solo esquema).
 *
 * - Separado de `clinic_roles` (G06) y de la tabla legacy `roles`: un rol de
 *   plataforma nunca concede acceso clínico (platform_admin sin membresía = denegado).
 * - Cero filas desde la migración: los códigos aprobados (p. ej. `platform_admin`)
 *   llegan por el seed G11, nunca por DDL.
 * - Timestamps DATETIME(6) en UTC: el default CURRENT_TIMESTAMP(6) registra UTC
 *   porque cada conexión fija SESSION time_zone='+00:00' (F1).
 * - Decisiones: docs/OD_006_DECISIONES_L3.md (R-L3-08, R-L3-08b).
 */
@Entity('platform_roles')
export class PlatformRole {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Index('uq_platform_roles_code', { unique: true })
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
