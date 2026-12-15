import {
  CanActivate,
  ExecutionContext,
  INestApplication,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { join } from 'path';
import { DataSource, FindOperator, Like } from 'typeorm';
import request from 'supertest';
import type { App } from 'supertest/types';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  PLATFORM_ADMIN_FORBIDDEN_MESSAGE,
  PlatformAdminGuard,
} from '../identidad/guards/platform-admin.guard';
import { UserPlatformRole } from '../identidad/entities/user-platform-role.entity';
import { Clinic } from './entities/clinic.entity';
import { PlatformRolesController } from './platform-roles.controller';
import { PlatformRolesService } from './platform-roles.service';
import { PlatformClinicsController } from './platform-clinics.controller';
import {
  CLINIC_CODE_CONFLICT_MESSAGE,
  PlatformClinicsService,
  escapeLike,
} from './platform-clinics.service';
import { OrganizacionModule } from './organizacion.module';
import {
  PlatformClinicStaffController,
  PublicInvitationsController,
} from './clinic-invitations.controller';
import { ClinicInvitationsService } from './clinic-invitations.service';
import { ClinicMembersService } from './clinic-members.service';
import { SecurityEventsService } from '../identidad/security-events.service';
import { ClinicAccessService } from './clinic-access.service';
import { ClinicContextGuard } from './guards/clinic-context.guard';
import { ClinicContextController } from './clinic-context.controller';

// El módulo importa UsuariosModule, que arrastra el guard de menú heredado (rutas src/...).
jest.mock('../common/guards/menu-rol.guard', () => ({
  MenuRolGuard: class {},
}));

/* ------------------------------------------------------------------ */
/* Base simulada: clínicas (UNIQUE de code insensible a mayúsculas) y   */
/* asignaciones de plataforma. JWT simulado: "Bearer user-<id>".        */
/* ------------------------------------------------------------------ */

interface Assignment {
  user_id: number;
  status: 'active' | 'revoked';
  role: { code: string };
}

const state = {
  clinics: [] as Clinic[],
  assignments: [] as Assignment[],
  nextId: 1,
  dupOnSave: false,
};

function likeMatch(value: string | null, op: FindOperator<string>): boolean {
  if (value === null) return false;
  const pattern = op.value
    .replace(/\\([\\%_])/g, '\u0000$1')
    .split('')
    .map((ch, i, all) => {
      if (all[i - 1] === '\u0000')
        return ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (ch === '\u0000') return '';
      if (ch === '%') return '.*';
      if (ch === '_') return '.';
      return ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('');
  return new RegExp(`^${pattern}$`, 'i').test(value);
}

function matchesClinic(c: Clinic, where: Record<string, unknown>): boolean {
  return Object.entries(where).every(([k, v]) => {
    const field = c[k as keyof Clinic] as string | null;
    if (v instanceof FindOperator)
      return likeMatch(field, v as FindOperator<string>);
    if (k === 'code' && typeof v === 'string')
      return (field ?? '').toLowerCase() === v.toLowerCase();
    return field === v;
  });
}

const assignArea = jest.fn().mockResolvedValue({ affectedRows: 1 });
const clinicRepo = {
  manager: {
    transaction: (run: (manager: unknown) => Promise<Clinic>) =>
      run({ getRepository: () => clinicRepo, query: assignArea }),
  },
  count: jest.fn(({ where }: { where: Record<string, unknown> }) =>
    Promise.resolve(
      state.clinics.filter((c) => matchesClinic(c, where)).length,
    ),
  ),
  create: jest.fn((data: Partial<Clinic>) => ({ ...data }) as Clinic),
  save: jest.fn((c: Clinic) => {
    if (
      state.dupOnSave ||
      (c.code !== null &&
        state.clinics.some(
          (x) => (x.code ?? '').toLowerCase() === c.code!.toLowerCase(),
        ))
    )
      return Promise.reject(
        Object.assign(new Error('dup'), { code: 'ER_DUP_ENTRY' }),
      );
    const now = new Date('2026-12-06T15:00:00.000Z');
    const row = { ...c, id: state.nextId++, created_at: now, updated_at: now };
    state.clinics.push(row);
    return Promise.resolve({ ...row });
  }),
  findOne: jest.fn(({ where }: { where: { id: number } }) =>
    Promise.resolve(state.clinics.find((c) => c.id === where.id) ?? null),
  ),
  findAndCount: jest.fn(
    ({
      where,
      skip,
      take,
    }: {
      where: Record<string, unknown> | Record<string, unknown>[];
      skip: number;
      take: number;
    }) => {
      const ors = Array.isArray(where) ? where : [where];
      const hit = state.clinics
        .filter((c) => ors.some((w) => matchesClinic(c, w)))
        .sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id);
      return Promise.resolve([hit.slice(skip, skip + take), hit.length]);
    },
  ),
};

const assignmentRepo = {
  count: jest.fn(
    ({
      where,
    }: {
      where: { user_id: number; status: string; role: { code: string } };
    }) =>
      Promise.resolve(
        state.assignments.filter(
          (a) =>
            a.user_id === where.user_id &&
            a.status === where.status &&
            a.role.code === where.role.code,
        ).length,
      ),
  ),
};

/** Sustituto de JwtAuthGuard: 401 sin "Bearer user-<id>" (la estrategia real se prueba aparte). */
class FakeJwtGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx
      .switchToHttp()
      .getRequest<{ headers: Record<string, string>; user?: unknown }>();
    const m = /^Bearer user-(\d+)$/.exec(req.headers.authorization ?? '');
    if (!m) throw new UnauthorizedException();
    req.user = { id: Number(m[1]), email: 'x@example.test', rol: null };
    return true;
  }
}

const ADMIN = 'Bearer user-1';
const CLINIC_ADMIN_ONLY = 'Bearer user-2';
const REVOKED = 'Bearer user-3';
const LEGACY_ADMIN = 'Bearer user-4';

let app: INestApplication<App>;

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({
    controllers: [PlatformClinicsController],
    providers: [
      PlatformClinicsService,
      PlatformAdminGuard,
      { provide: getRepositoryToken(Clinic), useValue: clinicRepo },
      {
        provide: getRepositoryToken(UserPlatformRole),
        useValue: assignmentRepo,
      },
    ],
  })
    .overrideGuard(JwtAuthGuard)
    .useClass(FakeJwtGuard)
    .compile();
  app = moduleRef.createNestApplication();
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  );
  await app.init();
});

afterAll(() => app.close());

beforeEach(() => {
  jest.clearAllMocks();
  state.clinics = [];
  state.nextId = 1;
  state.dupOnSave = false;
  state.assignments = [
    { user_id: 1, status: 'active', role: { code: 'platform_admin' } },
    // user-2 solo tiene una asignación de OTRO código (p. ej. un rol futuro).
    { user_id: 2, status: 'active', role: { code: 'clinic_admin' } },
    { user_id: 3, status: 'revoked', role: { code: 'platform_admin' } },
  ];
});

const http = () => request(app.getHttpServer());
const create = (auth: string, body: object) =>
  http().post('/platform/clinics').set('Authorization', auth).send(body);

describe('Autorización de /platform/clinics', () => {
  it('declares JwtAuthGuard before PlatformAdminGuard at controller level', () => {
    expect(
      Reflect.getMetadata(GUARDS_METADATA, PlatformClinicsController),
    ).toEqual([JwtAuthGuard, PlatformAdminGuard]);
  });

  it.each([
    ['POST', '/platform/clinics'],
    ['POST', '/platform/clinics/1/status'],
    ['GET', '/platform/clinics'],
    ['GET', '/platform/clinics/1'],
  ])('401 without a valid JWT on %s %s', async (method, url) => {
    const req =
      method === 'POST'
        ? http().post(url).send({ name: 'X' })
        : http().get(url);
    await req.expect(401);
    expect(clinicRepo.save).not.toHaveBeenCalled();
  });

  it.each([
    ['a user whose only assignment is another code', CLINIC_ADMIN_ONLY],
    ['a revoked platform_admin', REVOKED],
    ['a legacy global "Administrador" without platform role', LEGACY_ADMIN],
  ])('403 for %s', async (_label, auth) => {
    await http()
      .post('/platform/clinics/1/status')
      .set('Authorization', auth)
      .send({ status: 'active' })
      .expect(403);
    const res = await create(auth, { name: 'Clínica X' }).expect(403);
    expect((res.body as { message: string }).message).toBe(
      PLATFORM_ADMIN_FORBIDDEN_MESSAGE,
    );
    await http()
      .get('/platform/clinics')
      .set('Authorization', auth)
      .expect(403);
    expect(clinicRepo.save).not.toHaveBeenCalled();
  });

  it('X-Clinic-Id never grants access by itself', async () => {
    await http()
      .get('/platform/clinics')
      .set('Authorization', CLINIC_ADMIN_ONLY)
      .set('X-Clinic-Id', '1')
      .expect(403);
  });

  it('revoking the role cuts access on the very next request (same JWT)', async () => {
    await http()
      .get('/platform/clinics')
      .set('Authorization', ADMIN)
      .expect(200);
    state.assignments[0].status = 'revoked';
    await http()
      .get('/platform/clinics')
      .set('Authorization', ADMIN)
      .expect(403);
  });

  it('the guard queries only an ACTIVE platform_admin assignment of the caller', async () => {
    await http()
      .get('/platform/clinics')
      .set('Authorization', ADMIN)
      .expect(200);
    expect(assignmentRepo.count).toHaveBeenCalledWith({
      where: { user_id: 1, status: 'active', role: { code: 'platform_admin' } },
      relations: { role: true },
    });
  });

  it('a missing platform schema fails closed with 503', async () => {
    assignmentRepo.count.mockRejectedValueOnce(
      Object.assign(new Error('x'), { code: 'ER_NO_SUCH_TABLE' }),
    );
    await http()
      .get('/platform/clinics')
      .set('Authorization', ADMIN)
      .expect(503);
  });
});

describe('POST /platform/clinics', () => {
  it('admite áreas mixtas y rechaza una selección vacía', async () => {
    await create(ADMIN, { name: 'Centro', area_codes: [] }).expect(400);
    await create(ADMIN, {
      name: 'Centro',
      area_codes: ['general_medicine', 'dentistry'],
    }).expect(201);
    expect(assignArea).toHaveBeenCalledWith(expect.any(String), [
      expect.any(Number),
      'general_medicine',
    ]);
  });
  it('creates with explicit active status, trimmed name and lowercase code', async () => {
    const res = await create(ADMIN, {
      name: '  Clínica Sonrisa ',
      code: ' CS-Centro ',
      status: 'active',
    }).expect(201);
    expect(res.body).toEqual({
      id: 1,
      name: 'Clínica Sonrisa',
      code: 'cs-centro',
      status: 'active',
      created_at: '2026-12-06T15:00:00.000Z',
      updated_at: '2026-12-06T15:00:00.000Z',
    });
    expect(assignArea).toHaveBeenCalledWith(
      expect.stringContaining('clinic_area_types'),
      [expect.any(Number), 'dentistry'],
    );
    expect(clinicRepo.create).toHaveBeenCalledWith({
      name: 'Clínica Sonrisa',
      code: 'cs-centro',
      status: 'active',
    });
  });

  it('code is optional; empty code means none; suspended is allowed at creation', async () => {
    const pending = await create(ADMIN, { name: 'A' }).expect(201);
    expect((pending.body as { status: string }).status).toBe('suspended');
    await create(ADMIN, { name: 'B', code: '   ' }).expect(201);
    const res = await create(ADMIN, { name: 'C', status: 'suspended' }).expect(
      201,
    );
    expect((res.body as { status: string }).status).toBe('suspended');
    expect(state.clinics.map((c) => c.code)).toEqual([null, null, null]);
  });

  it('409 for a duplicate code regardless of case, without inserting', async () => {
    await create(ADMIN, { name: 'A', code: 'centro' }).expect(201);
    const res = await create(ADMIN, { name: 'B', code: 'CENTRO' }).expect(409);
    expect((res.body as { message: string }).message).toBe(
      CLINIC_CODE_CONFLICT_MESSAGE,
    );
    expect(state.clinics).toHaveLength(1);
  });

  it('409 when the UNIQUE constraint wins a race', async () => {
    state.dupOnSave = true;
    await create(ADMIN, { name: 'A', code: 'carrera' }).expect(409);
  });

  it.each([
    ['missing name', {}],
    ['blank name', { name: '   ' }],
    ['name over 150', { name: 'x'.repeat(151) }],
    ['code with spaces', { name: 'A', code: 'mi clinica' }],
    ['code with symbols', { name: 'A', code: 'clínica!' }],
    ['one-char code', { name: 'A', code: 'a' }],
    ['code over 64', { name: 'A', code: 'a'.repeat(65) }],
    ['code ending in dash', { name: 'A', code: 'abc-' }],
    ['disabled at creation', { name: 'A', status: 'disabled' }],
    ['unknown status', { name: 'A', status: 'open' }],
    ['undeclared field', { name: 'A', ruc: '123' }],
    ['clinic_id smuggled in body', { name: 'A', clinic_id: 9 }],
    ['non-string name', { name: 123 }],
  ])('400 for %s', async (_label, body) => {
    await create(ADMIN, body).expect(400);
    expect(clinicRepo.save).not.toHaveBeenCalled();
  });
});

describe('GET /platform/clinics', () => {
  beforeEach(async () => {
    for (const [name, code, status] of [
      ['Odonto Norte', 'norte', 'active'],
      ['Clínica 100% Dental', null, 'active'],
      ['Sonrisa Sur', 'sur_1', 'suspended'],
    ] as const) {
      await create(ADMIN, { name, ...(code ? { code } : {}), status }).expect(
        201,
      );
    }
  });

  it('lists paginated and ordered by name', async () => {
    const res = await http()
      .get('/platform/clinics?page=1&limit=2')
      .set('Authorization', ADMIN)
      .expect(200);
    const body = res.body as {
      data: Array<{ name: string }>;
      total: number;
      totalPages: number;
      page: number;
      limit: number;
    };
    expect(body.data.map((c) => c.name)).toEqual([
      'Clínica 100% Dental',
      'Odonto Norte',
    ]);
    expect(body).toMatchObject({ total: 3, page: 1, limit: 2, totalPages: 2 });
  });

  it('filters by status and searches name or code; LIKE wildcards are literal', async () => {
    const byStatus = await http()
      .get('/platform/clinics?status=suspended')
      .set('Authorization', ADMIN)
      .expect(200);
    expect((byStatus.body as { total: number }).total).toBe(1);

    const byCode = await http()
      .get('/platform/clinics?search=NORTE')
      .set('Authorization', ADMIN)
      .expect(200);
    expect(
      (byCode.body as { data: Array<{ code: string }> }).data.map(
        (c) => c.code,
      ),
    ).toEqual(['norte']);

    const literal = await http()
      .get('/platform/clinics?search=100%25')
      .set('Authorization', ADMIN)
      .expect(200);
    expect((literal.body as { total: number }).total).toBe(1);

    const underscore = await http()
      .get('/platform/clinics?search=o_n')
      .set('Authorization', ADMIN)
      .expect(200);
    expect((underscore.body as { total: number }).total).toBe(0);
  });

  it.each(['page=0', 'limit=101', 'limit=abc', 'status=deleted', 'foo=1'])(
    '400 for invalid query %s',
    async (qs) => {
      await http()
        .get(`/platform/clinics?${qs}`)
        .set('Authorization', ADMIN)
        .expect(400);
    },
  );
});

describe('GET /platform/clinics/:id', () => {
  it('returns the clinic, 404 when missing, 400 for a non-numeric id', async () => {
    await create(ADMIN, { name: 'A', code: 'aa' }).expect(201);
    const ok = await http()
      .get('/platform/clinics/1')
      .set('Authorization', ADMIN)
      .expect(200);
    expect((ok.body as { code: string }).code).toBe('aa');
    await http()
      .get('/platform/clinics/999')
      .set('Authorization', ADMIN)
      .expect(404);
    await http()
      .get('/platform/clinics/abc')
      .set('Authorization', ADMIN)
      .expect(400);
  });
});

describe('module wiring', () => {
  it('escapeLike escapes %, _ and backslash', () => {
    expect(escapeLike('a%b_c\\d')).toBe('a\\%b\\_c\\\\d');
  });

  it('OrganizacionModule registers clinics, staff/invitations, public invitation and clinic-context controllers', () => {
    expect(Reflect.getMetadata('controllers', OrganizacionModule)).toEqual([
      PlatformClinicsController,
      PlatformRolesController,
      PlatformClinicStaffController,
      PublicInvitationsController,
      ClinicContextController,
    ]);
    expect(Reflect.getMetadata('providers', OrganizacionModule)).toEqual([
      PlatformClinicsService,
      PlatformRolesService,
      PlatformAdminGuard,
      ClinicInvitationsService,
      ClinicMembersService,
      SecurityEventsService,
      ClinicAccessService,
      ClinicContextGuard,
    ]);
  });
});

describe('real TypeORM SQL (offline, no connection)', () => {
  it('guard and service queries compile to the expected joins and filters', async () => {
    const ds = new DataSource({
      type: 'mysql',
      database: 'sin_conexion_validacion_offline',
      entities: [join(__dirname, '..', '**', '*.entity.ts')],
    });
    // buildMetadatas() es protected: solo en esta prueba offline (patrón de G06).
    await (
      ds as unknown as { buildMetadatas(): Promise<void> }
    ).buildMetadatas();
    expect(ds.isInitialized).toBe(false);

    const guardSql = ds
      .getRepository(UserPlatformRole)
      .createQueryBuilder('upr')
      .setFindOptions({
        where: {
          user_id: 1,
          status: 'active',
          role: { code: 'platform_admin' },
        },
        relations: { role: true },
      })
      .getQuery();
    expect(guardSql).toMatch(/FROM `user_platform_roles`/);
    expect(guardSql).toMatch(/JOIN `platform_roles`/);
    expect(guardSql).toMatch(/`user_id` = :orm_param_\d+/);
    expect(guardSql).toMatch(/`status` = :orm_param_\d+/);
    expect(guardSql).toMatch(/`code` = :orm_param_\d+/);

    const listSql = ds
      .getRepository(Clinic)
      .createQueryBuilder('c')
      .setFindOptions({
        where: [
          { status: 'active', name: Like('%ab%') },
          { status: 'active', code: Like('%ab%') },
        ],
      })
      .getQuery();
    expect(listSql).toMatch(/`name` LIKE :orm_param_\d+/);
    expect(listSql).toMatch(/ OR /);
  });
});
