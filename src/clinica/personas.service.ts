import { validateCity } from '../referenciales/geograficos/validate-city';
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Brackets, DataSource, EntityManager } from 'typeorm';
import { ClinicPersona } from './entities/clinic-persona.entity';
import { Paciente } from './entities/paciente.entity';
import { Profesional } from './entities/profesional.entity';
import { ClinicEmployee } from '../organizacion/entities/clinic-employee.entity';
import type { CandidatesQueryDto, PersonaDataDto } from './dto/clinica.dto';

export interface PublicPersona {
  id: number;
  nombre: string;
  apellido: string;
  documento_tipo: string | null;
  documento_numero: string | null;
  fecha_nacimiento: string | null;
  telefono: string | null;
  email: string | null;
  direccion: string | null;
  ciudad: string | null;
  ciudad_id: number | null;
  ciudad_nombre?: string | null;
  status: string;
}

export const CLINIC_ERRORS = {
  documentExists: {
    code: 'PERSONA_DOCUMENT_EXISTS',
    message: 'Ya existe una persona con ese documento en esta clínica.',
  },
  personaNotFound: {
    code: 'PERSONA_NOT_FOUND',
    message: 'Persona no encontrada en esta clínica.',
  },
} as const;

export function normalizeDocument(v: string | null | undefined): string | null {
  if (typeof v !== 'string') return null;
  const n = v.trim().replace(/[.\s]/g, '').toUpperCase();
  return n === '' ? null : n;
}

export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (m) => `\\${m}`);
}

/** DATE de MySQL → 'AAAA-MM-DD' (la conexión usa UTC, F1). */
export function isoDate(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return typeof v === 'string' ? v.slice(0, 10) : null;
}

export function isDuplicate(error: unknown, key?: string): boolean {
  const e = error as {
    code?: string;
    message?: string;
    driverError?: { code?: string; sqlMessage?: string };
  };
  const dup =
    e?.code === 'ER_DUP_ENTRY' || e?.driverError?.code === 'ER_DUP_ENTRY';
  if (!dup || !key) return dup;
  const msg = `${e?.message ?? ''} ${e?.driverError?.sqlMessage ?? ''}`;
  return msg.includes(key);
}

export function publicPersona(p: ClinicPersona): PublicPersona {
  return {
    id: p.id,
    nombre: p.nombre,
    apellido: p.apellido,
    documento_tipo: p.documento_tipo,
    documento_numero: p.documento_numero,
    fecha_nacimiento: isoDate(p.fecha_nacimiento),
    telefono: p.telefono,
    email: p.email,
    direccion: p.direccion,
    ciudad: p.ciudad,
    ciudad_id: p.ciudad_id ?? null,
    ciudad_nombre: p.ciudadCatalogo?.nombre ?? null,
    status: p.status,
  };
}

/**
 * OD-006 V2 — Persona de clínica. Toda operación recibe el clinic_id del contexto
 * validado; una persona de otra clínica es "no encontrada" (AP-02). La búsqueda de
 * candidatos nunca cruza clínicas (AP-03, RN-01).
 */
@Injectable()
export class PersonasService {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  async find(
    m: EntityManager,
    clinicId: number,
    id: number,
    lock = false,
  ): Promise<ClinicPersona> {
    const p = await m.getRepository(ClinicPersona).findOne({
      where: { clinic_id: clinicId, id },
      ...(lock ? { lock: { mode: 'pessimistic_write' as const } } : {}),
    });
    if (!p) throw new NotFoundException(CLINIC_ERRORS.personaNotFound);
    return p;
  }

  async create(
    m: EntityManager,
    clinicId: number,
    data: PersonaDataDto,
    userId: number,
  ): Promise<ClinicPersona> {
    const repo = m.getRepository(ClinicPersona);
    await validateCity(m, data.ciudad_id, data.departamento_id);
    const doc = this.documentPair(data);
    try {
      return await repo.save(
        repo.create({
          clinic_id: clinicId,
          nombre: data.nombre,
          apellido: data.apellido,
          ...doc,
          fecha_nacimiento: data.fecha_nacimiento ?? null,
          telefono: data.telefono ?? null,
          email: data.email ?? null,
          direccion: data.direccion ?? null,
          ciudad_id: data.ciudad_id ?? null,
          status: 'active',
          created_by: userId,
        }),
      );
    } catch (error) {
      if (isDuplicate(error, 'uq_clinic_personas_documento'))
        throw new ConflictException(CLINIC_ERRORS.documentExists);
      throw error;
    }
  }

  async update(
    m: EntityManager,
    persona: ClinicPersona,
    data: PersonaDataDto,
  ): Promise<void> {
    // Solo los campos ENVIADOS: un formulario parcial (p. ej. el de profesionales, sin
    // fecha de nacimiento) no debe borrar datos cargados desde otro rol de la persona.
    // null explícito sí borra un dato opcional.
    await validateCity(m, data.ciudad_id, data.departamento_id);
    const changes: Partial<ClinicPersona> = {
      ...(data.ciudad_id !== undefined ? { ciudad_id: data.ciudad_id } : {}),
      nombre: data.nombre,
      apellido: data.apellido,
    };
    if (data.documento_numero !== undefined)
      Object.assign(changes, this.documentPair(data));
    for (const k of [
      'fecha_nacimiento',
      'telefono',
      'email',
      'direccion',
    ] as const)
      if (data[k] !== undefined) changes[k] = data[k] ?? null;
    try {
      await m
        .getRepository(ClinicPersona)
        .update({ clinic_id: persona.clinic_id, id: persona.id }, changes);
    } catch (error) {
      if (isDuplicate(error, 'uq_clinic_personas_documento'))
        throw new ConflictException(CLINIC_ERRORS.documentExists);
      throw error;
    }
  }

  /**
   * Tipo y número van juntos: sin número no se guarda tipo (CHECK de la 09). El número
   * se normaliza también aquí (no solo en el DTO): sin puntos ni espacios, en mayúsculas.
   */
  private documentPair(data: PersonaDataDto) {
    const numero = normalizeDocument(data.documento_numero);
    return numero
      ? {
          documento_tipo: (data.documento_tipo ??
            'ci') as ClinicPersona['documento_tipo'],
          documento_numero: numero,
        }
      : { documento_tipo: null, documento_numero: null };
  }

  /**
   * RN-01 — Posibles duplicados DENTRO de la clínica antes de crear: mismo documento,
   * mismo nombre y apellido, mismo apellido y fecha de nacimiento, o búsqueda libre `q`
   * (mín. 2 caracteres: soporta un solo apellido o nombres compuestos). Informa qué roles
   * tiene cada persona para reutilizarla (paciente, profesional, empleado).
   */
  async candidates(clinicId: number, q: CandidatesQueryDto) {
    const query = q.q?.trim() ?? '';
    const hasQ = query.length >= 2;
    const hasDoc = !!q.documento_numero;
    const hasName = !!(q.nombre && q.apellido);
    const hasBirth = !!(q.apellido && q.fecha_nacimiento);
    if (!hasQ && !hasDoc && !hasName && !hasBirth) return [];

    const qb = this.ds
      .getRepository(ClinicPersona)
      .createQueryBuilder('p')
      .where('p.clinic_id = :clinicId', { clinicId })
      .andWhere(
        new Brackets((w) => {
          if (hasQ) {
            const term = `%${escapeLike(query)}%`;
            const normDoc = normalizeDocument(query);
            if (normDoc) {
              w.orWhere('p.documento_numero = :qDoc', { qDoc: normDoc });
            }
            w.orWhere("p.nombre LIKE :qTerm ESCAPE '\\\\'", { qTerm: term });
            w.orWhere("p.apellido LIKE :qTerm ESCAPE '\\\\'", { qTerm: term });
            w.orWhere(
              "CONCAT(p.nombre, ' ', p.apellido) LIKE :qTerm ESCAPE '\\\\'",
              { qTerm: term },
            );
          }
          if (hasDoc)
            w.orWhere('p.documento_numero = :doc', {
              doc: normalizeDocument(q.documento_numero),
            });
          if (hasName)
            w.orWhere('(p.nombre = :nombre AND p.apellido = :apellido)', {
              nombre: q.nombre,
              apellido: q.apellido,
            });
          if (hasBirth)
            w.orWhere('(p.apellido = :ap2 AND p.fecha_nacimiento = :fn)', {
              ap2: q.apellido,
              fn: q.fecha_nacimiento,
            });
        }),
      )
      .orderBy('p.apellido')
      .addOrderBy('p.nombre')
      .limit(10);
    const personas = await qb.getMany();
    return this.withRoles(clinicId, personas);
  }

  async withRoles(clinicId: number, personas: ClinicPersona[]) {
    if (!personas.length) return [];
    const ids = personas.map((p) => p.id);
    const [pacientes, profesionales, empleados] = await Promise.all([
      this.ds.getRepository(Paciente).find({
        where: ids.map((id) => ({ clinic_id: clinicId, persona_id: id })),
      }),
      this.ds.getRepository(Profesional).find({
        where: ids.map((id) => ({ clinic_id: clinicId, persona_id: id })),
      }),
      this.ds.getRepository(ClinicEmployee).find({
        where: ids.map((id) => ({ clinic_id: clinicId, persona_id: id })),
      }),
    ]);
    return personas.map((p) => ({
      ...publicPersona(p),
      paciente_id: pacientes.find((x) => x.persona_id === p.id)?.id ?? null,
      profesional_id:
        profesionales.find((x) => x.persona_id === p.id)?.id ?? null,
      empleado_id: empleados.find((x) => x.persona_id === p.id)?.id ?? null,
    }));
  }
}
