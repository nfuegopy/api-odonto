import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import {
  SecurityEvent,
  type SecurityEventResult,
} from './entities/security-event.entity';

/** Tipos de evento admitidos (allowlist): evita textos libres en la auditoría. */
export const SECURITY_EVENT_TYPES = [
  'invitation.issued',
  'invitation.resent',
  'invitation.revoked',
  'invitation.accepted',
  'membership.revoked',
  'membership.role_granted',
  'membership.role_revoked',
  // Roles de clínica administrados desde plataforma (solo códigos).
  'role.created',
  'role.updated',
  // OD-006 V4: lectura y cambios de la ficha clínica (sin contenido clínico en details).
  'clinical_record.viewed',
  'clinical_record.background_updated',
  'consultation.created',
  'consultation.updated',
  'consultation.completed',
  'consultation.voided',
  // OD-006 V5/V6: odontograma, diagnósticos y tratamientos (solo ids y estados).
  'odontogram.viewed',
  'odontogram.dentition_changed',
  'odontogram.finding_added',
  'odontogram.finding_corrected',
  // Periodontograma (solo ids y cantidades, sin mediciones).
  'periodontogram.viewed',
  'periodontogram.created',
  'periodontogram.updated',
  'periodontogram.finalized',
  'periodontogram.voided',
  'diagnosis.created',
  'diagnosis.status_changed',
  'treatment.viewed',
  'treatment.plan_created',
  'treatment.plan_changed',
  'treatment.plan_decided',
  'treatment.item_completed',
  // Identidad y empleados de clínica (solo IDs y estados, sin PII ni texto libre).
  'employee.created',
  'employee.persona_linked',
  'employee.membership_linked',
  'employee.membership_unlinked',
  'employee.status_changed',
  // Catálogos clínicos globales (solo IDs, códigos y estados).
  'catalog.finding_created',
  'catalog.finding_updated',
  'catalog.finding_status_changed',
  'catalog.procedure_created',
  'catalog.procedure_updated',
  'catalog.procedure_status_changed',
  // Catálogo de procedimientos propios / overrides por clínica (solo IDs, códigos y estados).
  'clinic_catalog.override_saved',
  'clinic_catalog.procedure_created',
  'clinic_catalog.procedure_updated',
  'clinic_catalog.procedure_status_changed',
] as const;
export type SecurityEventType = (typeof SECURITY_EVENT_TYPES)[number];

export interface SecurityEventInput {
  event_type: SecurityEventType;
  result: SecurityEventResult;
  actor_user_id?: number | null;
  subject_user_id?: number | null;
  clinic_id?: number | null;
  invitation_id?: number | null;
  details?: Record<string, string | number | boolean | string[]> | null;
}

/** Claves que nunca pueden aparecer en details (defensa adicional). */
const FORBIDDEN_DETAIL_KEYS =
  /token|password|clave|secret|email|correo|hash|body/i;

/**
 * OD-006 G08a — Registro append-only de eventos de seguridad, SIEMPRE dentro de la
 * transacción del cambio auditado (si el cambio se revierte, el evento también).
 */
@Injectable()
export class SecurityEventsService {
  async record(
    manager: EntityManager,
    input: SecurityEventInput,
  ): Promise<void> {
    if (
      !(SECURITY_EVENT_TYPES as readonly string[]).includes(input.event_type)
    ) {
      throw new Error(`Tipo de evento no admitido: ${input.event_type}`);
    }
    const details = input.details ?? null;
    if (
      details &&
      Object.keys(details).some((k) => FORBIDDEN_DETAIL_KEYS.test(k))
    ) {
      throw new Error('details contiene una clave no permitida en auditoría.');
    }
    await manager.getRepository(SecurityEvent).insert({
      event_type: input.event_type,
      result: input.result,
      actor_user_id: input.actor_user_id ?? null,
      subject_user_id: input.subject_user_id ?? null,
      clinic_id: input.clinic_id ?? null,
      invitation_id: input.invitation_id ?? null,
      details,
    });
  }
}
