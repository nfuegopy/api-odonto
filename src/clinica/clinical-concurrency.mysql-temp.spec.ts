/**
 * Pedidos simultáneos sobre Odontograma, tratamientos y ficha clínica, con base real
 * (MySQL 8 o MariaDB 12.3.4). Mismas condiciones que periodontogram.mysql-temp.spec.ts:
 * OD_MYSQL_TEMP=1 y OD_MYSQL_TEMP_SCHEMA=tesaia_test_*, migrada, con seeds y 3 usuarios.
 */
import 'reflect-metadata';
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { DataSource } from 'typeorm';
import { buildRuntimeTypeOrmOptions } from '../database/runtime-typeorm.options';
import type { SecurityEventsService } from '../identidad/security-events.service';
import { ClinicalRecordsService } from './clinical-records.service';
import { OdontogramService } from './odontogram.service';
import { TreatmentsService } from './treatments.service';

const d = process.env.OD_MYSQL_TEMP_SCHEMA ? describe : describe.skip;

const code = async (p: Promise<unknown>) => {
  try {
    await p;
    return 'OK';
  } catch (e) {
    const err = e as {
      getStatus?: () => number;
      getResponse?: () => { code?: string };
      message: string;
    };
    return err.getStatus
      ? `${err.getStatus()}:${err.getResponse?.().code ?? ''}`
      : err.message;
  }
};
const both = async (a: Promise<unknown>, b: Promise<unknown>) =>
  (await Promise.all([code(a), code(b)])).sort();

describe('bloqueos compatibles con MariaDB', () => {
  it('ningún servicio usa pessimistic_read (TypeORM emite FOR SHARE)', () => {
    const src = join(__dirname, '..');
    const bad = readdirSync(src, { recursive: true, encoding: 'utf8' })
      .filter((f) => f.endsWith('.ts') && !f.endsWith('.spec.ts'))
      .filter((f) =>
        /mode: 'pessimistic_read'/.test(readFileSync(join(src, f), 'utf8')),
      );
    expect(bad).toEqual([]);
  });
});

d('concurrencia clínica en base real', () => {
  let ds: DataSource;
  let odonto: OdontogramService;
  let treatments: TreatmentsService;
  let records: ClinicalRecordsService;
  let clinic = 0;
  let professional = 0;
  let file = 0;
  const ana = { userId: 0, membershipId: 0 };

  const insert = async (table: string, row: Record<string, unknown>) => {
    const r: { insertId: number } = await ds.query(
      `INSERT INTO ${table} (${Object.keys(row).join(',')}) VALUES (${Object.keys(
        row,
      )
        .map(() => '?')
        .join(',')})`,
      Object.values(row),
    );
    return r.insertId;
  };
  const persona = (nombre: string) =>
    insert('clinic_personas', {
      clinic_id: clinic,
      nombre,
      apellido: 'Prueba',
      status: 'active',
      created_by: ana.userId,
    });
  const newPatient = async () =>
    insert('pacientes', {
      clinic_id: clinic,
      persona_id: await persona('Paciente'),
      numero_ficha: ++file,
      status: 'active',
      created_by: ana.userId,
    });
  const active = async (patient: number) => {
    const rows: Array<{ n: string }> = await ds.query(
      "SELECT COUNT(*) n FROM odontograma_registros WHERE paciente_id = ? AND estado = 'active'",
      [patient],
    );
    return Number(rows[0].n);
  };
  const finding = (patient: number, pieza: number) =>
    odonto.addFinding(clinic, patient, { pieza, finding_code: 'corona' }, ana);

  beforeAll(async () => {
    const env = process.env;
    if (
      env.OD_MYSQL_TEMP !== '1' ||
      !/^tesaia_test_[a-z0-9_]+$/.test(env.OD_MYSQL_TEMP_SCHEMA ?? '') ||
      env.DB_HOST !== '127.0.0.1' ||
      !env.DB_PORT ||
      env.DB_PORT === '3306' ||
      !env.DB_USERNAME ||
      env.DB_USERNAME.toLowerCase() === 'root'
    )
      throw new Error('Destino de prueba inválido');
    ds = new DataSource({
      ...(buildRuntimeTypeOrmOptions({
        ...env,
        DB_DATABASE: env.OD_MYSQL_TEMP_SCHEMA,
      }) as object),
      autoLoadEntities: undefined,
      entities: [join(__dirname, '..', '**', '*.entity.ts')],
    } as never);
    await ds.initialize();
    const events = {
      record: () => Promise.resolve(),
    } as unknown as SecurityEventsService;
    odonto = new OdontogramService(ds, events);
    treatments = new TreatmentsService(ds, events, odonto);
    records = new ClinicalRecordsService(ds, events);
    const users: Array<{ id: number }> = await ds.query(
      'SELECT id FROM usuarios ORDER BY id LIMIT 1',
    );
    ana.userId = Number(users[0].id);
    clinic = await insert('clinics', {
      name: `Concurrencia ${Date.now().toString(36)}`,
      status: 'active',
    });
    ana.membershipId = await insert('clinic_memberships', {
      clinic_id: clinic,
      user_id: ana.userId,
      status: 'active',
    });
    professional = await insert('profesionales', {
      clinic_id: clinic,
      persona_id: await persona('Ana'),
      membership_id: ana.membershipId,
      especialidad: 'Odontología',
      status: 'active',
      created_by: ana.userId,
    });
  }, 60000);

  afterAll(() => ds?.destroy());

  it('doble clic en el primer hallazgo y en uno posterior: queda uno solo', async () => {
    const p = await newPatient();
    for (const [i, pieza] of [11, 12, 13, 14].entries()) {
      expect(await both(finding(p, pieza), finding(p, pieza))).toEqual([
        '409:FINDING_DUPLICATE',
        'OK',
      ]);
      expect(await active(p)).toBe(i + 1);
    }
  });

  it('corregir dos veces el mismo hallazgo: la segunda se rechaza', async () => {
    const p = await newPatient();
    const { registros } = await finding(p, 11);
    const id = registros[0].id;
    expect(
      await both(
        odonto.correct(clinic, id, 'uno', ana),
        odonto.correct(clinic, id, 'dos', ana),
      ),
    ).toEqual(['409:FINDING_NOT_ACTIVE', 'OK']);
  });

  it('plan: agregar ítems a la vez y completar dos veces el mismo', async () => {
    const p = await newPatient();
    await treatments.createPlan(clinic, p, { titulo: 'Plan' }, ana);
    const [plan]: Array<{ id: number }> = await ds.query(
      'SELECT id FROM planes_tratamiento WHERE paciente_id = ?',
      [p],
    );
    const add = (pieza: number) =>
      treatments.addItem(
        clinic,
        plan.id,
        { procedure_code: 'corona', pieza, precio_unitario: 100, cantidad: 1 },
        ana,
      );
    expect(await both(add(11), add(12))).toEqual(['OK', 'OK']);
    const [{ total }]: Array<{ total: string }> = await ds.query(
      'SELECT total FROM planes_tratamiento WHERE id = ?',
      [plan.id],
    );
    expect(Number(total)).toBe(200);
    await treatments.propose(clinic, plan.id, ana);
    await treatments.decide(clinic, plan.id, 'accepted', null, ana);
    const [item]: Array<{ id: number }> = await ds.query(
      'SELECT id FROM plan_items WHERE plan_id = ? ORDER BY id LIMIT 1',
      [plan.id],
    );
    const done = () => treatments.completeItem(clinic, item.id, {}, ana);
    expect(await both(done(), done())).toEqual([
      '409:PLAN_ITEM_INVALID_STATE',
      'OK',
    ]);
    expect(await active(p)).toBe(1);
  });

  it('ficha: atender dos veces un turno y guardar antecedentes a la vez', async () => {
    const p = await newPatient();
    const turno = await insert('turnos', {
      clinic_id: clinic,
      paciente_id: p,
      profesional_id: professional,
      starts_at: '2031-01-10 13:00:00',
      ends_at: '2031-01-10 13:30:00',
      status: 'confirmed',
      created_by: ana.userId,
    });
    const attend = () =>
      records.createConsultation(
        clinic,
        p,
        { motivo: 'Control', turno_id: turno },
        ana,
      );
    expect(await both(attend(), attend())).toEqual([
      '409:CONSULTATION_APPOINTMENT_USED',
      'OK',
    ]);
    const save = (alergias: string) =>
      records.saveBackground(clinic, p, { condiciones: [], alergias }, ana);
    expect(await both(save('a'), save('b'))).toEqual(['OK', 'OK']);
  });
});
