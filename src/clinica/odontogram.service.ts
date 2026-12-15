import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, In } from 'typeorm';
import { SecurityEventsService } from '../identidad/security-events.service';
import { Paciente } from './entities/paciente.entity';
import { Profesional } from './entities/profesional.entity';
import { ClinicPersona } from './entities/clinic-persona.entity';
import { Consulta } from './entities/consulta.entity';
import { DentalFindingType } from './entities/dental-finding-type.entity';
import { Odontograma, type Denticion } from './entities/odontograma.entity';
import {
  OdontogramaRegistro,
  type Superficie,
} from './entities/odontograma-registro.entity';
import type { ClinicalActor } from './clinical-records.service';
import { CLINICAL_ISOLATION } from './clinical-transaction';

export const ODONTO_ERRORS = {
  patient: { code: 'PATIENT_NOT_FOUND', message: 'Paciente no encontrado.' },
  noLink: {
    code: 'RECORDS_NO_PROFESSIONAL_LINK',
    message:
      'Para registrar en el odontograma tu cuenta debe estar vinculada a una ficha profesional activa.',
  },
  finding: {
    code: 'FINDING_TYPE_INVALID',
    message: 'Hallazgo desconocido o inactivo.',
  },
  tooth: {
    code: 'TOOTH_INVALID',
    message: 'Pieza dental inválida (numeración FDI).',
  },
  dentition: {
    code: 'TOOTH_NOT_IN_DENTITION',
    message: 'La pieza no corresponde a la dentición del odontograma.',
  },
  surfaceRequired: {
    code: 'FINDING_SURFACE_REQUIRED',
    message: 'Este hallazgo se registra sobre una superficie.',
  },
  surfaceNotAllowed: {
    code: 'FINDING_SURFACE_NOT_ALLOWED',
    message: 'Este hallazgo se registra sobre la pieza completa.',
  },
  absent: {
    code: 'TOOTH_ABSENT',
    message:
      'La pieza figura como ausente. Corregí ese registro antes de agregar otros hallazgos.',
  },
  duplicate: {
    code: 'FINDING_DUPLICATE',
    message: 'Ese hallazgo ya está vigente en la pieza y superficie indicadas.',
  },
  consultation: {
    code: 'CONSULTATION_INVALID',
    message: 'La consulta no corresponde a este paciente o no es tuya.',
  },
  registro: {
    code: 'FINDING_NOT_FOUND',
    message: 'Registro del odontograma no encontrado.',
  },
  notActive: {
    code: 'FINDING_NOT_ACTIVE',
    message: 'El registro ya no está vigente.',
  },
  notAuthor: {
    code: 'FINDING_NOT_AUTHOR',
    message: 'Solo el profesional que registró el hallazgo puede corregirlo.',
  },
} as const;

/** FDI: permanentes 11-18…41-48; temporales 51-55…81-85. */
export function isPermanent(p: number): boolean {
  const q = Math.floor(p / 10);
  const n = p % 10;
  return q >= 1 && q <= 4 && n >= 1 && n <= 8;
}
export function isPrimary(p: number): boolean {
  const q = Math.floor(p / 10);
  const n = p % 10;
  return q >= 5 && q <= 8 && n >= 1 && n <= 5;
}
export function toothInDentition(p: number, d: Denticion): boolean {
  if (d === 'permanente') return isPermanent(p);
  if (d === 'temporal') return isPrimary(p);
  return isPermanent(p) || isPrimary(p);
}

export async function ownProfessional(
  m: EntityManager,
  clinicId: number,
  membershipId: number,
) {
  return m.getRepository(Profesional).findOne({
    where: {
      clinic_id: clinicId,
      membership_id: membershipId,
      status: 'active',
    },
  });
}

export interface NewFinding {
  pieza: number;
  superficie?: Superficie | null;
  finding_code: string;
  nota?: string | null;
  consulta_id?: number | null;
}

/**
 * OD-006 V5 — Odontograma. Historial append-only por pieza FDI y superficie; el estado
 * actual son los registros `active`. Toda escritura bloquea la fila del odontograma del
 * paciente (se crea al primer uso) para serializar cambios concurrentes.
 */
@Injectable()
export class OdontogramService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly events: SecurityEventsService,
  ) {}

  protected now(): Date {
    return new Date();
  }

  private async patient(
    m: EntityManager,
    clinicId: number,
    pacienteId: number,
  ) {
    const p = await m
      .getRepository(Paciente)
      .findOne({ where: { clinic_id: clinicId, id: pacienteId } });
    if (!p) throw new NotFoundException(ODONTO_ERRORS.patient);
    return p;
  }

  /** Obtiene (o crea) y BLOQUEA el odontograma del paciente. */
  async lock(
    m: EntityManager,
    clinicId: number,
    pacienteId: number,
    userId: number,
  ): Promise<Odontograma> {
    await this.patient(m, clinicId, pacienteId);
    const repo = m.getRepository(Odontograma);
    // Si ya existe toma el bloqueo exclusivo sin cambiar nada. INSERT IGNORE tomaba uno
    // compartido y dos pedidos simultáneos se interbloqueaban (error 1213).
    await m.query(
      "INSERT INTO odontogramas (clinic_id, paciente_id, denticion, updated_by) VALUES (?, ?, 'permanente', ?) ON DUPLICATE KEY UPDATE id = odontogramas.id",
      [clinicId, pacienteId, userId],
    );
    const o = await repo.findOne({
      where: { clinic_id: clinicId, paciente_id: pacienteId },
      lock: { mode: 'pessimistic_write' },
    });
    return o!;
  }

  async view(clinicId: number, pacienteId: number, actor: ClinicalActor) {
    const m = this.ds.manager;
    await this.patient(m, clinicId, pacienteId);
    const o = await m
      .getRepository(Odontograma)
      .findOne({ where: { clinic_id: clinicId, paciente_id: pacienteId } });
    const catalogo = await m.getRepository(DentalFindingType).find({
      where: { active: true },
      order: { sort_order: 'ASC', name: 'ASC' },
    });
    const registros = await m.getRepository(OdontogramaRegistro).find({
      where: { clinic_id: clinicId, paciente_id: pacienteId },
      order: { registrado_at: 'DESC', id: 'DESC' },
    });
    const types = registros.length
      ? await m.getRepository(DentalFindingType).find({
          where: {
            id: In([...new Set(registros.map((r) => r.finding_type_id))]),
          },
        })
      : [];
    const profIds = [...new Set(registros.map((r) => r.profesional_id))];
    const profs = profIds.length
      ? await m
          .getRepository(Profesional)
          .find({ where: { clinic_id: clinicId, id: In(profIds) } })
      : [];
    const pers = profs.length
      ? await m.getRepository(ClinicPersona).find({
          where: {
            clinic_id: clinicId,
            id: In(profs.map((p) => p.persona_id)),
          },
        })
      : [];
    const profName = (id: number) => {
      const pe = pers.find(
        (x) => x.id === profs.find((p) => p.id === id)?.persona_id,
      );
      return pe ? `${pe.nombre} ${pe.apellido}` : '';
    };
    const own = await ownProfessional(m, clinicId, actor.membershipId);
    await this.events.record(m, {
      event_type: 'odontogram.viewed',
      result: 'success',
      actor_user_id: actor.userId,
      clinic_id: clinicId,
      details: { paciente_id: pacienteId },
    });
    return {
      denticion: o?.denticion ?? 'permanente',
      catalogo: catalogo.map((t) => ({
        code: t.code,
        name: t.name,
        applies_to: t.applies_to,
        category: t.category,
        color: t.color,
        is_absence: !!t.is_absence,
      })),
      registros: registros.map((r) => {
        const t = types.find((x) => x.id === r.finding_type_id);
        return {
          id: r.id,
          pieza: r.pieza,
          superficie: r.superficie,
          finding: t
            ? {
                code: t.code,
                name: t.name,
                color: t.color,
                category: t.category,
                is_absence: !!t.is_absence,
              }
            : null,
          estado: r.estado,
          nota: r.nota,
          consulta_id: r.consulta_id,
          registrado_at: r.registrado_at.toISOString(),
          profesional: {
            id: r.profesional_id,
            nombre: profName(r.profesional_id),
          },
          superseded_by_id: r.superseded_by_id,
          cerrado_at: r.cerrado_at?.toISOString() ?? null,
          motivo_cierre: r.motivo_cierre,
          es_autor: !!own && own.id === r.profesional_id,
        };
      }),
      profesional_propio: own ? { id: own.id } : null,
    };
  }

  async setDentition(
    clinicId: number,
    pacienteId: number,
    denticion: Denticion,
    actor: ClinicalActor,
  ) {
    await this.ds.transaction(CLINICAL_ISOLATION, async (m) => {
      const o = await this.lock(m, clinicId, pacienteId, actor.userId);
      if (o.denticion !== denticion) {
        await m
          .getRepository(Odontograma)
          .update(
            { clinic_id: clinicId, id: o.id },
            { denticion, updated_by: actor.userId },
          );
        await this.events.record(m, {
          event_type: 'odontogram.dentition_changed',
          result: 'success',
          actor_user_id: actor.userId,
          clinic_id: clinicId,
          details: { paciente_id: pacienteId, denticion },
        });
      }
    });
    return this.view(clinicId, pacienteId, actor);
  }

  async addFinding(
    clinicId: number,
    pacienteId: number,
    input: NewFinding,
    actor: ClinicalActor,
  ) {
    await this.ds.transaction(CLINICAL_ISOLATION, (m) =>
      this.addFindingIn(m, clinicId, pacienteId, input, actor),
    );
    return this.view(clinicId, pacienteId, actor);
  }

  /**
   * Agrega un hallazgo DENTRO de una transacción abierta (también la usan los
   * tratamientos al completar un procedimiento). `supersedeIds`: registros vigentes que
   * este hallazgo reemplaza (p. ej. la caries tratada por la restauración).
   */
  async addFindingIn(
    m: EntityManager,
    clinicId: number,
    pacienteId: number,
    input: NewFinding,
    actor: ClinicalActor,
    supersedeIds: number[] = [],
  ): Promise<number> {
    const own = await ownProfessional(m, clinicId, actor.membershipId);
    if (!own) throw new ForbiddenException(ODONTO_ERRORS.noLink);
    const o = await this.lock(m, clinicId, pacienteId, actor.userId);
    if (!isPermanent(input.pieza) && !isPrimary(input.pieza))
      throw new UnprocessableEntityException(ODONTO_ERRORS.tooth);
    if (!toothInDentition(input.pieza, o.denticion))
      throw new UnprocessableEntityException(ODONTO_ERRORS.dentition);
    const type = await m
      .getRepository(DentalFindingType)
      .findOne({ where: { code: input.finding_code, active: true } });
    if (!type) throw new UnprocessableEntityException(ODONTO_ERRORS.finding);
    const sup = input.superficie ?? null;
    if (type.applies_to === 'surface' && !sup)
      throw new UnprocessableEntityException(ODONTO_ERRORS.surfaceRequired);
    if (type.applies_to === 'tooth' && sup)
      throw new UnprocessableEntityException(ODONTO_ERRORS.surfaceNotAllowed);
    if (input.consulta_id) {
      const c = await m
        .getRepository(Consulta)
        .findOne({ where: { clinic_id: clinicId, id: input.consulta_id } });
      if (
        !c ||
        c.paciente_id !== pacienteId ||
        c.profesional_id !== own.id ||
        c.status === 'voided'
      )
        throw new UnprocessableEntityException(ODONTO_ERRORS.consultation);
    }

    const repo = m.getRepository(OdontogramaRegistro);
    const activos = await repo.find({
      where: {
        clinic_id: clinicId,
        paciente_id: pacienteId,
        pieza: input.pieza,
        estado: 'active',
      },
    });
    const activeTypes = activos.length
      ? await m
          .getRepository(DentalFindingType)
          .find({ where: { id: In(activos.map((a) => a.finding_type_id)) } })
      : [];
    const ausente = activos.find(
      (a) => activeTypes.find((t) => t.id === a.finding_type_id)?.is_absence,
    );
    const replacing = new Set(supersedeIds);
    if (ausente && !replacing.has(ausente.id) && !type.is_absence)
      throw new UnprocessableEntityException(ODONTO_ERRORS.absent);
    if (
      activos.some(
        (a) =>
          !replacing.has(a.id) &&
          a.finding_type_id === type.id &&
          (a.superficie ?? null) === sup,
      )
    )
      throw new ConflictException(ODONTO_ERRORS.duplicate);

    const now = this.now();
    const r = await repo.insert({
      clinic_id: clinicId,
      paciente_id: pacienteId,
      pieza: input.pieza,
      superficie: sup,
      finding_type_id: type.id,
      estado: 'active',
      nota: input.nota ?? null,
      profesional_id: own.id,
      consulta_id: input.consulta_id ?? null,
      registrado_at: now,
      created_by: actor.userId,
    });
    const id = Number((r.identifiers[0] as { id: number }).id);
    // Pieza ausente: los demás hallazgos vigentes de la pieza quedan reemplazados.
    const toSupersede = type.is_absence
      ? activos.map((a) => a.id)
      : activos.filter((a) => replacing.has(a.id)).map((a) => a.id);
    if (toSupersede.length)
      await repo.update(
        { clinic_id: clinicId, id: In(toSupersede) },
        {
          estado: 'superseded',
          superseded_by_id: id,
          cerrado_at: now,
          cerrado_by: actor.userId,
        },
      );
    await this.events.record(m, {
      event_type: 'odontogram.finding_added',
      result: 'success',
      actor_user_id: actor.userId,
      clinic_id: clinicId,
      details: {
        paciente_id: pacienteId,
        registro_id: id,
        reemplaza: toSupersede.length,
      },
    });
    return id;
  }

  /** Corrección de un registro erróneo: queda en el historial con motivo y autor. */
  async correct(
    clinicId: number,
    registroId: number,
    motivo: string,
    actor: ClinicalActor,
  ) {
    const pacienteId = await this.ds.transaction(
      CLINICAL_ISOLATION,
      async (m) => {
        const r0 = await m
          .getRepository(OdontogramaRegistro)
          .findOne({ where: { clinic_id: clinicId, id: registroId } });
        if (!r0) throw new NotFoundException(ODONTO_ERRORS.registro);
        await this.lock(m, clinicId, r0.paciente_id, actor.userId);
        const r = await m
          .getRepository(OdontogramaRegistro)
          .findOne({ where: { clinic_id: clinicId, id: registroId } });
        if (r!.estado !== 'active')
          throw new ConflictException(ODONTO_ERRORS.notActive);
        const own = await ownProfessional(m, clinicId, actor.membershipId);
        if (!own || own.id !== r!.profesional_id)
          throw new ForbiddenException(ODONTO_ERRORS.notAuthor);
        await m.getRepository(OdontogramaRegistro).update(
          { clinic_id: clinicId, id: registroId },
          {
            estado: 'corrected',
            cerrado_at: this.now(),
            cerrado_by: actor.userId,
            motivo_cierre: motivo,
          },
        );
        await this.events.record(m, {
          event_type: 'odontogram.finding_corrected',
          result: 'success',
          actor_user_id: actor.userId,
          clinic_id: clinicId,
          details: { paciente_id: r!.paciente_id, registro_id: registroId },
        });
        return r!.paciente_id;
      },
    );
    return this.view(clinicId, pacienteId, actor);
  }
}
