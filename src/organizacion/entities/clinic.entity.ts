import { Check, Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

export const CLINIC_STATUSES = ['active', 'suspended', 'disabled'] as const;
export type ClinicStatus = (typeof CLINIC_STATUSES)[number];

/**
 * OD-006-G06 — Clínica: raíz del tenant (solo esquema).
 *
 * - Empresa = clínica SIN fiscalidad: sin RUC obligatorio ni reutilización de
 *   contribuyentes; zona horaria, moneda, contactos y sedes quedan para un ticket
 *   posterior (D-G06-4).
 * - status ∈ {active, suspended, disabled} SIN default: el servicio de alta debe
 *   fijarlo explícitamente (decisión del propietario). `disabled` solo se revierte
 *   por acción administrativa autorizada y auditada (R-L3-01).
 * - code opcional y único si se define (varios NULL permitidos por MySQL).
 * - Las tablas dependientes de clínica (G07+) usarán FKs compuestas
 *   (clinic_id, id_recurso); esta entidad no tiene relaciones salientes.
 * - Decisiones: docs/OD_006_DECISIONES_L3.md; ticket .ai-local/delegaciones/OD-006-G06.md.
 */
@Entity('clinics')
@Check('chk_clinics_status', "`status` IN ('active', 'suspended', 'disabled')")
export class Clinic {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ type: 'varchar', length: 150, nullable: false })
  name: string;

  @Index('uq_clinics_code', { unique: true })
  @Column({ type: 'varchar', length: 64, nullable: true })
  code: string | null;

  @Column({ type: 'varchar', length: 20, nullable: false })
  status: ClinicStatus;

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
