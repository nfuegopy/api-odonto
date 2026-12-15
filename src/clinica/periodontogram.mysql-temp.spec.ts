/**
 * Periodontograma sobre MySQL REAL, con FKs, CHECKs y dos conexiones.
 *
 * Solo corre con OD_MYSQL_TEMP=1 y OD_MYSQL_TEMP_SCHEMA=tesaia_test_* (instancia aislada
 * en loopback, nunca el puerto 3306, usuario distinto de root), con las migraciones ya
 * aplicadas. Crea sus propias clínicas y fichas ficticias.
 */
import 'reflect-metadata';
import { join } from 'path';
import { DataSource } from 'typeorm';
import { Periodontogram1800000000022 } from '../database/migrations/1800000000022-Periodontogram';
import { buildRuntimeTypeOrmOptions } from '../database/runtime-typeorm.options';
import type { SecurityEventsService } from '../identidad/security-events.service';
import type {
  PerioToothDto,
  SavePeriodontogramDto,
} from './dto/periodontogram.dto';
import { PeriodontogramService } from './periodontogram.service';

const d = process.env.OD_MYSQL_TEMP_SCHEMA ? describe : describe.skip;
const AT = '2026-01-10T10:00:00-03:00';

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

d('periodontogram on isolated MySQL', () => {
  let ds: DataSource;
  let perio: PeriodontogramService;
  const events: Array<{ event_type: string }> = [];
  let A = 0;
  let B = 0;
  let patient = 0;
  let idle = 0;
  let patientB = 0;
  const ana = { userId: 0, membershipId: 0 };
  const luis = { userId: 0, membershipId: 0 };
  const admin = { userId: 0, membershipId: 0 };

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
  const persona = (clinic_id: number, nombre: string) =>
    insert('clinic_personas', {
      clinic_id,
      nombre,
      apellido: 'Prueba',
      status: 'active',
      created_by: admin.userId,
    });
  const newPatient = async (clinic_id: number, ficha: number, status: string) =>
    insert('pacientes', {
      clinic_id,
      persona_id: await persona(clinic_id, 'Paciente'),
      numero_ficha: ficha,
      status,
      created_by: admin.userId,
    });
  const body = (
    version: number,
    piezas: PerioToothDto[],
  ): SavePeriodontogramDto => ({ version, evaluado_at: AT, piezas });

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
    perio = new PeriodontogramService(ds, {
      record: (_m: unknown, e: { event_type: string }) => {
        events.push(e);
        return Promise.resolve();
      },
    } as unknown as SecurityEventsService);
    const users: Array<{ id: number }> = await ds.query(
      'SELECT id FROM usuarios ORDER BY id LIMIT 3',
    );
    const tag = Date.now().toString(36);
    A = await insert('clinics', { name: `Perio A ${tag}`, status: 'active' });
    B = await insert('clinics', { name: `Perio B ${tag}`, status: 'active' });
    for (const [i, actor] of [admin, ana, luis].entries()) {
      actor.userId = Number(users[i].id);
      actor.membershipId = await insert('clinic_memberships', {
        clinic_id: A,
        user_id: actor.userId,
        status: 'active',
      });
    }
    for (const [actor, nombre] of [
      [ana, 'Ana'],
      [luis, 'Luis'],
    ] as const)
      await insert('profesionales', {
        clinic_id: A,
        persona_id: await persona(A, nombre),
        membership_id: actor.membershipId,
        especialidad: 'Odontología',
        status: 'active',
        created_by: admin.userId,
      });
    patient = await newPatient(A, 1, 'active');
    idle = await newPatient(A, 2, 'inactive');
    patientB = await newPatient(B, 1, 'active');
  }, 60000);

  afterAll(() => ds?.destroy());

  it('repetir la migración no duplica tablas, permisos ni menús', async () => {
    const count = () =>
      ds.query(
        `SELECT (SELECT COUNT(*) FROM clinic_permissions) a, (SELECT COUNT(*) FROM clinic_role_permissions) b,
                (SELECT COUNT(*) FROM clinic_navigation) c`,
      );
    const before: unknown = await count();
    const q = ds.createQueryRunner();
    await new Periodontogram1800000000022().up(q);
    await q.release();
    expect(await count()).toEqual(before);
  });

  it('solo dentist recibe los permisos nuevos', async () => {
    const rows: Array<{ code: string }> = await ds.query(
      `SELECT DISTINCT r.code FROM clinic_role_permissions x JOIN clinic_roles r ON r.id = x.role_id
        JOIN clinic_permissions p ON p.id = x.permission_id WHERE p.code LIKE 'clinic.periodontogram.%'`,
    );
    expect(rows.map((r) => r.code)).toEqual(['dentist']);
  });

  it('sin ficha profesional, paciente inactivo, de otra clínica o fecha futura: no crea', async () => {
    expect(await code(perio.create(A, patient, {}, admin))).toBe(
      '403:RECORDS_NO_PROFESSIONAL_LINK',
    );
    expect(await code(perio.create(A, idle, {}, ana))).toBe(
      '422:PATIENT_INACTIVE',
    );
    expect(await code(perio.create(A, patientB, {}, ana))).toBe(
      '404:PATIENT_NOT_FOUND',
    );
    expect(
      await code(
        perio.create(A, patient, { evaluado_at: '2999-01-01T00:00:00Z' }, ana),
      ),
    ).toBe('422:PERIO_DATE_FUTURE');
    expect(
      await code(perio.create(A, patient, { consulta_id: 999999 }, ana)),
    ).toBe('422:CONSULTATION_INVALID');
  });

  it('dos altas simultáneas crean un solo borrador', async () => {
    const out = await Promise.all([
      code(perio.create(A, patient, { evaluado_at: AT }, ana)),
      code(perio.create(A, patient, { evaluado_at: AT }, ana)),
    ]);
    expect(out.sort()).toEqual(['409:PERIO_DRAFT_EXISTS', 'OK']);
    expect((await perio.list(A, patient, ana)).evaluaciones).toHaveLength(1);
  });

  it('ciclo completo: seis sitios, ceros, versión, autoría, cierre y anulación', async () => {
    const { id } = (await perio.list(A, patient, ana)).evaluaciones[0];
    expect(await code(perio.finalize(A, id, 1, ana))).toBe('422:PERIO_EMPTY');
    const saved = await perio.save(
      A,
      id,
      body(1, [
        {
          pieza: 16,
          estado: 'presente',
          movilidad: 0,
          furca_v: 1,
          sitios: [
            { sitio: 'DL', sondaje: 3 },
            { sitio: 'MV', sondaje: 5, recesion: 2, sangrado: true },
            { sitio: 'V', sondaje: 0, recesion: 0, sangrado: false },
            { sitio: 'DV', sondaje: 4, recesion: -1 },
            { sitio: 'ML', placa: true },
            { sitio: 'L', supuracion: false },
          ],
        },
        { pieza: 18, estado: 'ausente', sitios: [] },
        {
          pieza: 46,
          estado: 'implante',
          sitios: [{ sitio: 'V', sondaje: 2, recesion: 1 }],
        },
      ]),
      ana,
    );
    expect(saved.version).toBe(2);
    expect(saved.evaluado_at).toBe('2026-01-10T13:00:00.000Z');
    const t16 = saved.piezas[0];
    expect(t16).toMatchObject({ movilidad: 0, furca_v: 1, furca_m: null });
    expect(t16.sitios.map((s) => [s.sitio, s.sondaje, s.nic])).toEqual([
      ['MV', 5, 7],
      ['V', 0, 0],
      ['DV', 4, 3],
      ['ML', null, null],
      ['L', null, null],
      ['DL', 3, null],
    ]);
    expect(t16.sitios.map((s) => s.sangrado)).toEqual([
      true,
      false,
      null,
      null,
      null,
      null,
    ]);
    expect(saved.piezas[2].sitios[0].nic).toBeNull();
    expect(saved.resumen).toEqual({
      sitios_sondados: 5,
      sondaje_max: 5,
      sangrado: { con: 1, registrados: 2 },
      placa: { con: 1, registrados: 1 },
      supuracion: { con: 0, registrados: 1 },
    });

    expect(await code(perio.save(A, id, body(1, []), ana))).toBe(
      '409:PERIO_VERSION_CONFLICT',
    );
    expect(await code(perio.save(A, id, body(2, []), luis))).toBe(
      '403:PERIO_NOT_AUTHOR',
    );
    expect(await code(perio.view(B, id, ana))).toBe('404:PERIO_NOT_FOUND');
    expect(await code(perio.save(B, id, body(2, []), ana))).toBe(
      '404:PERIO_NOT_FOUND',
    );
    // Una regla incumplida no borra lo que ya estaba guardado.
    expect(
      await code(
        perio.save(
          A,
          id,
          body(2, [{ pieza: 11, estado: 'presente', furca_v: 1, sitios: [] }]),
          ana,
        ),
      ),
    ).toBe('422:PERIO_RULE');
    expect((await perio.view(A, id, luis)).piezas).toHaveLength(3);

    const final = await perio.finalize(A, id, 2, ana);
    expect(final).toMatchObject({ estado: 'final', version: 3 });
    expect(await code(perio.save(A, id, body(3, []), ana))).toBe(
      '409:PERIO_LOCKED',
    );
    expect(await code(perio.finalize(A, id, 3, ana))).toBe('409:PERIO_LOCKED');

    expect(await code(perio.void(A, id, 'Error', luis))).toBe(
      '403:PERIO_NOT_AUTHOR',
    );
    const voided = await perio.void(A, id, 'Paciente equivocado', ana);
    expect(voided).toMatchObject({
      estado: 'voided',
      motivo_anulacion: 'Paciente equivocado',
    });
    expect(voided.piezas).toHaveLength(3);
    expect(await code(perio.void(A, id, 'Otra vez', ana))).toBe(
      '409:PERIO_VOIDED',
    );
    expect(events.map((e) => e.event_type)).toEqual(
      expect.arrayContaining([
        'periodontogram.created',
        'periodontogram.updated',
        'periodontogram.finalized',
        'periodontogram.voided',
        'periodontogram.viewed',
      ]),
    );
  });

  it('cada profesional tiene su borrador y la base rechaza datos imposibles', async () => {
    const a = await perio.create(A, patient, { evaluado_at: AT }, ana);
    const b = await perio.create(A, patient, { evaluado_at: AT }, luis);
    expect(a.id).not.toBe(b.id);
    const bad = (pieza: number, estado: string, movilidad: number | null) =>
      code(
        insert('periodontograma_piezas', {
          clinic_id: A,
          periodontograma_id: a.id,
          pieza,
          estado,
          movilidad,
        }),
      );
    expect(await bad(55, 'presente', null)).toMatch(/chk_/);
    expect(await bad(11, 'ausente', 1)).toMatch(/chk_/);
    expect(
      await code(
        insert('periodontograma_piezas', {
          clinic_id: B,
          periodontograma_id: a.id,
          pieza: 11,
          estado: 'presente',
        }),
      ),
    ).toMatch(/foreign key/i);
  });
});
