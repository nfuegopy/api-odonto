/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- resultados de pipe/query sin tipar en pruebas */
/**
 * OD-006 V2/V3 — SQL REAL de pacientes, profesionales y agenda sobre MySQL, SIN migrar.
 *
 * Solo corre con OD_MYSQL_TEMP=1. Crea las tablas de las migraciones 09/10 como
 * TEMPORARY TABLE (sin las FKs, que MySQL no admite en tablas temporales) en
 * odontologia_api_test, con UNA conexión: son invisibles para otras sesiones, no hacen
 * commit implícito y desaparecen al cerrar. No persiste nada ni toca tablas reales
 * (solo lee `clinics`/`clinic_memberships` y bloquea la fila de la clínica 11).
 *
 * Lo que NO cubre (requiere aplicar 09/10 en test): las FKs compuestas y la
 * concurrencia entre dos conexiones.
 */
import 'reflect-metadata';
import { readFileSync } from 'fs';
import { join } from 'path';
import { DataSource } from 'typeorm';
import { buildRuntimeTypeOrmOptions } from '../database/runtime-typeorm.options';
import { V2_CREATE_ORDER } from '../database/migrations/1800000000009-ClinicPersonasPatientsProfessionals';
import { TURNOS_CREATE_SQL } from '../database/migrations/1800000000010-Appointments';
import { PersonasService } from './personas.service';
import { PatientsService } from './patients.service';
import { ProfessionalsService } from './professionals.service';
import { AppointmentsService } from './appointments.service';
import { ScheduleService } from './schedule.service';
import type { PersonaDataDto } from './dto/clinica.dto';

jest.mock('../common/guards/menu-rol.guard', () => ({
  MenuRolGuard: class {},
}));

const RUN = process.env.OD_MYSQL_TEMP === '1';
const d = RUN ? describe : describe.skip;

const A = 11; // Clinica Mia (real, solo lectura/bloqueo)
const B = 999001; // clínica ficticia: sin fila en clinics (no hay FKs en temporales)
const USER = 4;

function temporary(sql: string): string {
  const lines = sql
    .replace('CREATE TABLE', 'CREATE TEMPORARY TABLE')
    .replace(
      '`ciudad` varchar(100) NULL,',
      '`ciudad` varchar(100) NULL, `ciudad_id` int unsigned NULL,',
    )
    .split('\n')
    .filter((l) => !/FOREIGN KEY/.test(l));
  // La línea anterior al cierre no puede terminar en coma.
  const close = lines.findIndex((l) => l.startsWith(')'));
  lines[close - 1] = lines[close - 1].replace(/,$/, '');
  return lines.join('\n');
}

function readEnv(): Record<string, string> {
  const raw = readFileSync(join(__dirname, '..', '..', '.env'), 'utf8');
  return Object.fromEntries(
    raw
      .split(/\r?\n/)
      .filter((l) => /^[A-Z_]+=/.test(l))
      .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]),
  );
}

class TestClock extends AppointmentsService {
  at = new Date();
  protected now(): Date {
    return new Date(this.at);
  }
}

const persona = (
  nombre: string,
  apellido: string,
  extra: Partial<PersonaDataDto> = {},
) => ({ nombre, apellido, ...extra }) as PersonaDataDto;
const code = async (p: Promise<unknown>) => {
  try {
    await p;
    return 'OK';
  } catch (e) {
    const err = e as {
      getStatus?: () => number;
      getResponse?: () => { code?: string };
    };
    return `${err.getStatus?.()}:${err.getResponse?.().code ?? ''}`;
  }
};

d('V2/V3 on real MySQL (temporary tables, nothing persists)', () => {
  let ds: DataSource;
  let personas: PersonasService;
  let patients: PatientsService;
  let profs: ProfessionalsService;
  let appts: TestClock;

  beforeAll(async () => {
    const isolated = process.env.OD_MYSQL_TEMP_SCHEMA;
    if (
      isolated &&
      (!/^tesaia_test_[a-z0-9_]+$/.test(isolated) ||
        process.env.DB_HOST !== '127.0.0.1' ||
        !process.env.DB_USERNAME ||
        process.env.DB_USERNAME.toLowerCase() === 'root')
    )
      throw new Error('Destino de prueba inválido');
    const env = isolated ? process.env : readEnv();
    const database = isolated || 'odontologia_api_test';
    ds = new DataSource({
      ...(buildRuntimeTypeOrmOptions({
        ...env,
        DB_DATABASE: database,
      }) as object),
      autoLoadEntities: undefined,
      entities: [join(__dirname, '..', '**', '*.entity.ts')],
      extra: { connectionLimit: 1 },
    } as never);
    await ds.initialize();
    const [{ db }] = await ds.query('SELECT DATABASE() AS db');
    if (db !== database) throw new Error('base inesperada');
    for (const sql of [...V2_CREATE_ORDER, TURNOS_CREATE_SQL])
      await ds.query(temporary(sql));
    personas = new PersonasService(ds);
    patients = new PatientsService(ds, personas);
    profs = new ProfessionalsService(ds, personas);
    appts = new TestClock(ds, new ScheduleService(ds));
  }, 30000);

  afterAll(async () => {
    await ds?.destroy(); // las tablas temporales desaparecen con la conexión
  });

  it('numero_ficha is correlative per clinic', async () => {
    const p1 = await patients.create(
      A,
      { persona: persona('José', 'Pérez', { documento_numero: '1234567' }) },
      USER,
    );
    const p2 = await patients.create(
      A,
      { persona: persona('Ana', 'Gómez') },
      USER,
    );
    const b1 = await patients.create(
      B,
      { persona: persona('José', 'Pérez', { documento_numero: '1234567' }) },
      USER,
    );
    expect([p1.numero_ficha, p2.numero_ficha, b1.numero_ficha]).toEqual([
      1, 2, 1,
    ]);
    expect(p1.persona.documento_tipo).toBe('ci');
  });

  it('same document: 409 in the same clinic, allowed in another (AC-P01/P02)', async () => {
    expect(
      await code(
        patients.create(
          A,
          {
            persona: persona('Otro', 'Nombre', {
              documento_numero: '1.234.567',
            }),
          },
          USER,
        ),
      ),
    ).toBe('409:PERSONA_DOCUMENT_EXISTS');
  });

  it('isolation: a patient of A is 404 from B; lists never mix clinics', async () => {
    const listA = await patients.list(A, {});
    const idA = listA.data[0].id;
    expect(await code(patients.get(B, idA))).toBe('404:PATIENT_NOT_FOUND');
    const listB = await patients.list(B, {});
    expect(listB.total).toBe(1);
    expect(listA.total).toBe(2);
  });

  it('search by accent-insensitive name, document and file number', async () => {
    expect((await patients.list(A, { q: 'jose perez' })).total).toBe(1);
    expect((await patients.list(A, { q: 'PEREZ' })).total).toBe(1);
    expect((await patients.list(A, { q: '1.234' })).total).toBe(1);
    expect(
      (await patients.list(A, { q: '2' })).data.map((p) => p.persona.nombre),
    ).toContain('Ana');
    expect((await patients.list(A, { q: '%' })).total).toBe(0);
  });

  it('duplicate candidates only inside the clinic (RN-01, AP-03)', async () => {
    const a = await personas.candidates(A, {
      nombre: 'Jose',
      apellido: 'Perez',
    });
    expect(a).toHaveLength(1);
    expect(a[0].paciente_id).not.toBeNull();
    const none = await personas.candidates(A, {
      documento_numero: 'NO-EXISTE',
    });
    expect(none).toHaveLength(0);
  });

  it('legal guardian must be another persona of the same clinic', async () => {
    const madre = await patients.create(
      A,
      { persona: persona('María', 'López') },
      USER,
    );
    const hijo = await patients.create(
      A,
      {
        persona: persona('Lucas', 'López', { fecha_nacimiento: '2018-04-02' }),
        responsable_persona_id: madre.persona.id,
        responsable_relacion: 'madre',
      },
      USER,
    );
    expect(hijo.responsable?.persona.nombre).toBe('María');
    expect(hijo.persona.fecha_nacimiento).toBe('2018-04-02');
    const personaB = (await patients.list(B, {})).data[0].persona.id;
    expect(
      await code(
        patients.update(A, hijo.id, {
          responsable_persona_id: personaB,
          responsable_relacion: 'padre',
        }),
      ),
    ).toBe('404:PERSONA_NOT_FOUND');
    expect(
      await code(
        patients.update(A, hijo.id, {
          responsable_persona_id: hijo.persona.id,
          responsable_relacion: 'otro',
        }),
      ),
    ).toBe('400:PATIENT_RESPONSIBLE_SELF');
  });

  it('one persona can be patient and professional without duplication (AC-P03)', async () => {
    const ana = (await patients.list(A, { q: 'Ana' })).data[0];
    const prof = await profs.create(
      A,
      {
        persona_id: ana.persona.id,
        especialidad: 'ortodoncia',
        matricula: 'm-100',
      },
      USER,
    );
    expect(prof.persona.id).toBe(ana.persona.id);
    expect(prof.matricula).toBe('M-100'); // normalizada por el servicio
    expect(prof.membership_id).toBeNull();
    expect(
      await code(
        profs.create(
          A,
          { persona_id: ana.persona.id, especialidad: 'endodoncia' },
          USER,
        ),
      ),
    ).toBe('409:PROFESSIONAL_EXISTS');
    expect(
      await code(patients.create(A, { persona_id: ana.persona.id }, USER)),
    ).toBe('409:PATIENT_EXISTS');
    const [{ n }] = await ds.query(
      "SELECT COUNT(*) AS n FROM clinic_personas WHERE clinic_id = ? AND nombre = 'Ana'",
      [A],
    );
    expect(Number(n)).toBe(1);
  });

  it('professional rules: license unique per clinic, membership of the same clinic', async () => {
    expect(
      await code(
        profs.create(
          A,
          {
            persona: persona('Carlos', 'Benítez'),
            especialidad: 'endodoncia',
            matricula: 'M-100',
          },
          USER,
        ),
      ),
    ).toBe('409:PROFESSIONAL_LICENSE_EXISTS');
    const [m] = await ds.query(
      "SELECT id FROM clinic_memberships WHERE clinic_id = ? AND status = 'active' LIMIT 1",
      [A],
    );
    expect(
      await code(
        profs.create(
          B,
          {
            persona: persona('Eva', 'Ruiz'),
            especialidad: 'otra',
            membership_id: m.id,
          },
          USER,
        ),
      ),
    ).toBe('422:PROFESSIONAL_MEMBERSHIP_INVALID');
    const linked = await profs.create(
      A,
      {
        persona: persona('Dana', 'Dentista'),
        especialidad: 'odontologia_general',
        membership_id: m.id,
      },
      USER,
    );
    expect(linked.membership_id).toBe(m.id);
    expect(
      await code(
        profs.create(
          A,
          {
            persona: persona('Otra', 'Cuenta'),
            especialidad: 'otra',
            membership_id: m.id,
          },
          USER,
        ),
      ),
    ).toBe('409:PROFESSIONAL_MEMBERSHIP_TAKEN');
  });

  it('a partial persona update keeps the fields it did not send', async () => {
    const hijo = (await patients.list(A, { q: 'Lucas' })).data[0];
    const prof = await profs.create(
      A,
      { persona_id: hijo.persona.id, especialidad: 'otra' },
      USER,
    );
    await profs.update(A, prof.id, {
      persona: persona('Lucas', 'López Ruiz', { telefono: '0981 123456' }),
    });
    const after = await patients.get(A, hijo.id);
    expect(after.persona.apellido).toBe('López Ruiz');
    expect(after.persona.telefono).toBe('0981 123456');
    expect(after.persona.fecha_nacimiento).toBe('2018-04-02');
    await profs.setStatus(A, prof.id, 'inactive');
  });

  describe('agenda', () => {
    let pacJose: number;
    let pacAna: number;
    let profAna: number;
    let profDana: number;
    const at = (iso: string) => iso;

    beforeAll(async () => {
      appts.at = new Date('2026-12-10T10:00:00Z');
      const list = (await patients.list(A, {})).data;
      pacJose = list.find((p) => p.persona.nombre === 'José')!.id;
      pacAna = list.find((p) => p.persona.nombre === 'Ana')!.id;
      const pl = (await profs.list(A, {})).data;
      profAna = pl.find((p) => p.persona.nombre === 'Ana')!.id;
      profDana = pl.find((p) => p.persona.nombre === 'Dana')!.id;
    });

    it('creates with UTC storage from a Paraguay-offset input', async () => {
      const t = await appts.create(
        A,
        {
          paciente_id: pacJose,
          profesional_id: profDana,
          starts_at: at('2026-12-11T09:00:00-03:00'),
          duracion_min: 30,
        },
        USER,
      );
      expect(t.starts_at).toBe('2026-12-11T12:00:00.000Z');
      expect(t.ends_at).toBe('2026-12-11T12:30:00.000Z');
      expect(t.status).toBe('scheduled');
      expect(t.paciente.nombre).toBe('José Pérez');
    });

    it('rejects overlaps for the professional and for the patient; adjacent slots are fine', async () => {
      expect(
        await code(
          appts.create(
            A,
            {
              paciente_id: pacAna,
              profesional_id: profDana,
              starts_at: '2026-12-11T12:15:00Z',
              duracion_min: 30,
            },
            USER,
          ),
        ),
      ).toBe('409:APPOINTMENT_OVERLAP_PROFESSIONAL');
      expect(
        await code(
          appts.create(
            A,
            {
              paciente_id: pacJose,
              profesional_id: profAna,
              starts_at: '2026-12-11T12:00:00Z',
              duracion_min: 15,
            },
            USER,
          ),
        ),
      ).toBe('409:APPOINTMENT_OVERLAP_PATIENT');
      expect(
        await code(
          appts.create(
            A,
            {
              paciente_id: pacAna,
              profesional_id: profDana,
              starts_at: '2026-12-11T12:30:00Z',
              duracion_min: 30,
            },
            USER,
          ),
        ),
      ).toBe('OK');
    });

    it('cancelling frees the slot; cancelled cannot change again', async () => {
      const [t] = await appts.list(A, {
        from: '2026-12-11T12:00:00Z',
        to: '2026-12-11T12:30:00Z',
        profesional_id: profDana,
      });
      const c = await appts.transition(
        A,
        t.id,
        'cancelled',
        USER,
        'Paciente avisó',
      );
      expect(c.status).toBe('cancelled');
      expect(c.cancel_reason).toBe('Paciente avisó');
      expect(await code(appts.transition(A, t.id, 'confirmed', USER))).toBe(
        '409:APPOINTMENT_INVALID_TRANSITION',
      );
      expect(
        await code(
          appts.create(
            A,
            {
              paciente_id: pacJose,
              profesional_id: profDana,
              starts_at: '2026-12-11T12:00:00Z',
              duracion_min: 30,
            },
            USER,
          ),
        ),
      ).toBe('OK');
    });

    it('reschedule checks overlaps (excluding itself) and resets confirmation', async () => {
      const day = await appts.list(A, {
        from: '2026-12-11T00:00:00Z',
        to: '2026-12-12T00:00:00Z',
      });
      const first = day.find(
        (t) =>
          t.status === 'scheduled' &&
          t.starts_at === '2026-12-11T12:00:00.000Z',
      )!;
      await appts.transition(A, first.id, 'confirmed', USER);
      expect(
        await code(
          appts.reschedule(
            A,
            first.id,
            { starts_at: '2026-12-11T12:40:00Z', duracion_min: 30 },
            USER,
          ),
        ),
      ).toBe('409:APPOINTMENT_OVERLAP_PROFESSIONAL');
      const moved = await appts.reschedule(
        A,
        first.id,
        { starts_at: '2026-12-11T12:10:00Z', duracion_min: 20 },
        USER,
      );
      expect(moved.status).toBe('scheduled');
      expect(moved.duracion_min).toBe(20);
    });

    it('attendance only once the appointment started; no past bookings', async () => {
      const [t] = await appts.list(A, {
        from: '2026-12-11T12:30:00Z',
        to: '2026-12-11T13:00:00Z',
        profesional_id: profDana,
      });
      expect(await code(appts.transition(A, t.id, 'attended', USER))).toBe(
        '409:APPOINTMENT_NOT_STARTED',
      );
      appts.at = new Date('2026-12-11T12:35:00Z');
      expect((await appts.transition(A, t.id, 'attended', USER)).status).toBe(
        'attended',
      );
      expect(
        await code(
          appts.create(
            A,
            {
              paciente_id: pacAna,
              profesional_id: profAna,
              starts_at: '2026-12-11T10:00:00Z',
              duracion_min: 30,
            },
            USER,
          ),
        ),
      ).toBe('422:APPOINTMENT_IN_PAST');
    });

    it('participants must belong to the clinic of the context and be active', async () => {
      const pacB = (await patients.list(B, {})).data[0].id;
      expect(
        await code(
          appts.create(
            A,
            {
              paciente_id: pacB,
              profesional_id: profAna,
              starts_at: '2026-12-12T12:00:00Z',
              duracion_min: 30,
            },
            USER,
          ),
        ),
      ).toBe('422:APPOINTMENT_PATIENT_INVALID');
      expect(
        await code(
          appts.create(
            B,
            {
              paciente_id: pacB,
              profesional_id: profAna,
              starts_at: '2026-12-12T12:00:00Z',
              duracion_min: 30,
            },
            USER,
          ),
        ),
      ).toBe('422:APPOINTMENT_PROFESSIONAL_INVALID');
      await profs.setStatus(A, profAna, 'inactive');
      expect(
        await code(
          appts.create(
            A,
            {
              paciente_id: pacAna,
              profesional_id: profAna,
              starts_at: '2026-12-12T12:00:00Z',
              duracion_min: 30,
            },
            USER,
          ),
        ),
      ).toBe('422:APPOINTMENT_PROFESSIONAL_INVALID');
    });

    it('lists by range and clinic only; rejects ranges over 6 weeks', async () => {
      expect(
        await appts.list(B, {
          from: '2026-12-01T00:00:00Z',
          to: '2026-12-31T00:00:00Z',
        }),
      ).toHaveLength(0);
      expect(
        (
          await appts.list(A, {
            from: '2026-12-11T00:00:00-03:00',
            to: '2026-12-12T00:00:00-03:00',
          })
        ).length,
      ).toBeGreaterThan(0);
      expect(
        await code(
          appts.list(A, {
            from: '2026-12-01T00:00:00Z',
            to: '2027-02-01T00:00:00Z',
          }),
        ),
      ).toBe('400:APPOINTMENT_RANGE_INVALID');
    });
  });
});
