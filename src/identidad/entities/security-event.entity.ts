import {
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { jsonColumnTransformer } from '../../database/json-transformer';
import { Usuario } from '../../gestion/usuarios/entities/usuario.entity';
import { Clinic } from '../../organizacion/entities/clinic.entity';
import { ClinicInvitation } from '../../organizacion/entities/clinic-invitation.entity';

export const SECURITY_EVENT_RESULTS = ['success', 'denied', 'failed'] as const;
export type SecurityEventResult = (typeof SECURITY_EVENT_RESULTS)[number];

/**
 * OD-006-G08a — Evento de seguridad mínimo (append-only, solo esquema).
 *
 * - Verificación, invitación y cambios de privilegio: tipo, resultado, actor, sujeto,
 *   clínica e invitación opcionales, instante.
 * - `details`: JSON solo con datos NO secretos (p. ej. códigos de rol). Nunca token,
 *   contraseña, correo ni cuerpo de mensajes: lo garantiza el servicio emisor.
 * - Sin updated_at: los eventos no se editan.
 */
@Entity('security_events')
@Index('idx_security_events_clinic_occurred', ['clinic_id', 'occurred_at'])
@Index('idx_security_events_subject_occurred', [
  'subject_user_id',
  'occurred_at',
])
@Index('idx_security_events_type_occurred', ['event_type', 'occurred_at'])
@Index('idx_security_events_actor_user_id', ['actor_user_id'])
@Index('idx_security_events_invitation_id', ['invitation_id'])
@Check(
  'chk_security_events_result',
  "`result` IN ('success', 'denied', 'failed')",
)
@Check('chk_security_events_event_type', 'CHAR_LENGTH(`event_type`) > 0')
export class SecurityEvent {
  @PrimaryGeneratedColumn({ type: 'int', unsigned: true })
  id: number;

  @Column({ type: 'varchar', length: 64, nullable: false })
  event_type: string;

  @Column({ type: 'varchar', length: 20, nullable: false })
  result: SecurityEventResult;

  @Column({ type: 'int', unsigned: true, nullable: true })
  actor_user_id: number | null;

  @Column({ type: 'int', unsigned: true, nullable: true })
  subject_user_id: number | null;

  @Column({ type: 'int', unsigned: true, nullable: true })
  clinic_id: number | null;

  @Column({ type: 'int', unsigned: true, nullable: true })
  invitation_id: number | null;

  @Column({ type: 'json', nullable: true, transformer: jsonColumnTransformer })
  details: Record<string, unknown> | null;

  @Column({
    type: 'datetime',
    precision: 6,
    nullable: false,
    default: () => 'CURRENT_TIMESTAMP(6)',
  })
  occurred_at: Date;

  @ManyToOne(() => Usuario, {
    nullable: true,
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({
    name: 'actor_user_id',
    foreignKeyConstraintName: 'fk_security_events_actor_user_id',
  })
  actor: Usuario | null;

  @ManyToOne(() => Usuario, {
    nullable: true,
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({
    name: 'subject_user_id',
    foreignKeyConstraintName: 'fk_security_events_subject_user_id',
  })
  subject: Usuario | null;

  @ManyToOne(() => Clinic, {
    nullable: true,
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({
    name: 'clinic_id',
    foreignKeyConstraintName: 'fk_security_events_clinic_id',
  })
  clinic: Clinic | null;

  @ManyToOne(() => ClinicInvitation, {
    nullable: true,
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({
    name: 'invitation_id',
    foreignKeyConstraintName: 'fk_security_events_invitation_id',
  })
  invitation: ClinicInvitation | null;
}
