import {
  CanActivate,
  ExecutionContext,
  INestApplication,
  UnauthorizedException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import request from 'supertest';
import type { App } from 'supertest/types';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  ClinicAccessService,
  ClinicSchemaMissingError,
  type ActiveClinicMembership,
} from './clinic-access.service';
import { ClinicContextController } from './clinic-context.controller';
import { ClinicMembersService } from './clinic-members.service';
import {
  CLINIC_CONTEXT_ERRORS,
  ClinicContextGuard,
} from './guards/clinic-context.guard';

/* ------------------------------------------------------------------ */
/* Modelo en memoria con las MISMAS reglas que el SQL del servicio:     */
/* clínica active + membresía active + rol active → permisos de roles.  */
/* JWT simulado: "Bearer user-<id>". Clínicas A=1, B=2.                 */
/* ------------------------------------------------------------------ */

type Status = 'active' | 'suspended' | 'revoked' | 'disabled';
const db = {
  clinics: new Map<number, { name: string; status: Status }>(),
  memberships: [] as Array<{
    id: number;
    clinic_id: number;
    user_id: number;
    status: Status;
    roles: Array<{ code: string; status: 'active' | 'revoked' }>;
  }>,
  rolePerms: { clinic_admin: ['clinic.members.read'], dentist: [] } as Record<
    string,
    string[]
  >,
  missingSchema: false,
};

const ADMIN_A = 10; // clinic_admin en A
const DENTIST_AB = 11; // dentist en A y en B
const PLATFORM = 12; // platform_admin sin membresías

function reset() {
  db.clinics = new Map([
    [1, { name: 'Clínica A', status: 'active' }],
    [2, { name: 'Clínica B', status: 'active' }],
  ]);
  db.memberships = [
    {
      id: 100,
      clinic_id: 1,
      user_id: ADMIN_A,
      status: 'active',
      roles: [{ code: 'clinic_admin', status: 'active' }],
    },
    {
      id: 101,
      clinic_id: 1,
      user_id: DENTIST_AB,
      status: 'active',
      roles: [{ code: 'dentist', status: 'active' }],
    },
    {
      id: 200,
      clinic_id: 2,
      user_id: DENTIST_AB,
      status: 'active',
      roles: [{ code: 'dentist', status: 'active' }],
    },
  ];
  db.missingSchema = false;
}

const fakeAccess = new (class extends ClinicAccessService {
  constructor() {
    super({} as DataSource);
  }
  activeMemberships(
    userId: number,
    clinicId?: number,
  ): Promise<ActiveClinicMembership[]> {
    if (db.missingSchema) return Promise.reject(new ClinicSchemaMissingError());
    const out = db.memberships
      .filter(
        (m) =>
          m.user_id === userId &&
          m.status === 'active' &&
          (clinicId === undefined || m.clinic_id === clinicId) &&
          db.clinics.get(m.clinic_id)?.status === 'active',
      )
      .map((m) => {
        const roles = m.roles.filter((r) => r.status === 'active');
        return {
          membership_id: m.id,
          clinic: {
            id: m.clinic_id,
            name: db.clinics.get(m.clinic_id)!.name,
            code: null,
          },
          roles: roles.map((r) => ({ code: r.code, name: r.code })),
          permissions: [
            ...new Set(roles.flatMap((r) => db.rolePerms[r.code] ?? [])),
          ],
        };
      })
      .filter((m) => m.roles.length > 0);
    return Promise.resolve(out);
  }
})();

const members = {
  list: jest.fn((clinicId: number) =>
    Promise.resolve(
      db.memberships
        .filter((m) => m.clinic_id === clinicId)
        .map((m) => ({ membership_id: m.id, clinic_id: m.clinic_id })),
    ),
  ),
};

class FakeJwtGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx
      .switchToHttp()
      .getRequest<{ headers: Record<string, string>; user?: unknown }>();
    const m = /^Bearer user-(\d+)$/.exec(req.headers.authorization ?? '');
    if (!m) throw new UnauthorizedException();
    req.user = { id: Number(m[1]) };
    return true;
  }
}

let app: INestApplication<App>;

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({
    controllers: [ClinicContextController],
    providers: [
      { provide: DataSource, useValue: { query: jest.fn() } },
      ClinicContextGuard,
      { provide: ClinicAccessService, useValue: fakeAccess },
      { provide: ClinicMembersService, useValue: members },
    ],
  })
    .overrideGuard(JwtAuthGuard)
    .useClass(FakeJwtGuard)
    .compile();
  app = moduleRef.createNestApplication();
  await app.init();
});

afterAll(() => app.close());
beforeEach(() => {
  reset();
  jest.clearAllMocks();
});

type Body = { code?: string; membership_id?: number };
const body = (res: { body: unknown }) => res.body as Body;

const get = (path: string, user?: number, clinic?: string) => {
  let r = request(app.getHttpServer()).get(path);
  if (user !== undefined) r = r.set('Authorization', `Bearer user-${user}`);
  if (clinic !== undefined) r = r.set('X-Clinic-Id', clinic);
  return r;
};

describe('V1-6 ClinicContextGuard — headers and errors', () => {
  it('401 without JWT, before looking at the clinic', async () => {
    await get('/clinic/context', undefined, '1').expect(401);
  });

  it('403 CLINIC_CONTEXT_REQUIRED without X-Clinic-Id', async () => {
    const res = await get('/clinic/context', ADMIN_A).expect(403);
    expect(body(res).code).toBe(CLINIC_CONTEXT_ERRORS.required.code);
  });

  it.each(['abc', '0', '-1', '1.5', '01', '99999999999', '1,2'])(
    '400 CLINIC_CONTEXT_INVALID for malformed header %p',
    async (h) => {
      const res = await get('/clinic/context', ADMIN_A, h).expect(400);
      expect(body(res).code).toBe(CLINIC_CONTEXT_ERRORS.invalid.code);
    },
  );

  it('503 (fail-closed) when the clinic schema is missing', async () => {
    db.missingSchema = true;
    await get('/clinic/context', ADMIN_A, '1').expect(503);
  });
});

describe('V1-6 ClinicContextGuard — isolation between clinics', () => {
  it('returns the effective context for an active member', async () => {
    const res = await get('/clinic/context', ADMIN_A, '1').expect(200);
    expect(res.body).toEqual({
      clinic_id: 1,
      clinic_name: 'Clínica A',
      membership_id: 100,
      roles: ['clinic_admin'],
      role_names: ['clinic_admin'],
      permissions: ['clinic.members.read'],
    });
  });

  it('403 CLINIC_ACCESS_DENIED with the header of a clinic where the user is not a member', async () => {
    const res = await get('/clinic/members', ADMIN_A, '2').expect(403);
    expect(body(res).code).toBe(CLINIC_CONTEXT_ERRORS.denied.code);
    expect(members.list).not.toHaveBeenCalled();
  });

  it('admin of A only ever lists members of A', async () => {
    const res = await get('/clinic/members', ADMIN_A, '1').expect(200);
    expect(members.list).toHaveBeenCalledWith(1);
    expect(
      (res.body as Array<{ clinic_id: number }>).every(
        (m) => m.clinic_id === 1,
      ),
    ).toBe(true);
  });

  it('403 for an unknown clinic id (same answer as a foreign clinic)', async () => {
    const res = await get('/clinic/context', ADMIN_A, '999').expect(403);
    expect(body(res).code).toBe(CLINIC_CONTEXT_ERRORS.denied.code);
  });

  it('platform_admin without membership has no implicit clinical access', async () => {
    await get('/clinic/context', PLATFORM, '1').expect(403);
    await get('/clinic/members', PLATFORM, '1').expect(403);
  });

  it('a user in two clinics gets the context of the selected one', async () => {
    const a = await get('/clinic/context', DENTIST_AB, '1').expect(200);
    const b = await get('/clinic/context', DENTIST_AB, '2').expect(200);
    expect(body(a).membership_id).toBe(101);
    expect(body(b).membership_id).toBe(200);
  });
});

describe('V1-6 ClinicContextGuard — permissions', () => {
  it('dentist has context but no clinic.members.read → 403 CLINIC_PERMISSION_DENIED', async () => {
    await get('/clinic/context', DENTIST_AB, '1').expect(200);
    const res = await get('/clinic/members', DENTIST_AB, '1').expect(403);
    expect(body(res).code).toBe(CLINIC_CONTEXT_ERRORS.permission.code);
    expect(members.list).not.toHaveBeenCalled();
  });
});

describe('V1-6 ClinicContextGuard — revocation takes effect on the next request', () => {
  it.each([
    [
      'membership suspended',
      () => {
        db.memberships[0].status = 'suspended';
      },
    ],
    [
      'membership revoked',
      () => {
        db.memberships[0].status = 'revoked';
      },
    ],
    [
      'clinic suspended',
      () => {
        db.clinics.get(1)!.status = 'suspended';
      },
    ],
    [
      'clinic disabled',
      () => {
        db.clinics.get(1)!.status = 'disabled';
      },
    ],
    [
      'last active role revoked',
      () => {
        db.memberships[0].roles[0].status = 'revoked';
      },
    ],
  ])('%s → 403 with the same token', async (_, mutate) => {
    await get('/clinic/members', ADMIN_A, '1').expect(200);
    mutate();
    const res = await get('/clinic/members', ADMIN_A, '1').expect(403);
    expect(body(res).code).toBe(CLINIC_CONTEXT_ERRORS.denied.code);
  });

  it('losing a role removes its permission but keeps the context of the remaining role', async () => {
    db.memberships[0].roles.push({ code: 'dentist', status: 'active' });
    await get('/clinic/members', ADMIN_A, '1').expect(200);
    db.memberships[0].roles[0].status = 'revoked';
    await get('/clinic/members', ADMIN_A, '1').expect(403);
    await get('/clinic/context', ADMIN_A, '1').expect(200);
  });
});

describe('V1-6 ClinicAccessService — SQL contract', () => {
  const query = jest.fn<Promise<unknown>, [string, unknown[]]>();
  const service = new ClinicAccessService({ query } as unknown as DataSource);

  beforeEach(() => query.mockReset());

  it('filters by user, active clinic, active membership and active roles, and groups permissions', async () => {
    // C4: un solo viaje; filas de roles ('role') y de permisos ('perm').
    query.mockResolvedValueOnce([
      {
        kind: 'role',
        membership_id: '7',
        clinic_id: '11',
        clinic_name: 'Mia',
        clinic_code: null,
        role_code: 'clinic_admin',
        role_name: 'Admin',
        perm_code: null,
      },
      {
        kind: 'role',
        membership_id: '7',
        clinic_id: '11',
        clinic_name: 'Mia',
        clinic_code: null,
        role_code: 'dentist',
        role_name: 'Odontólogo',
        perm_code: null,
      },
      { kind: 'perm', clinic_id: 11, perm_code: 'clinic.members.read' },
    ]);
    const out = await service.activeMemberships(4);
    const sql = String(query.mock.calls[0][0]);
    expect(query).toHaveBeenCalledTimes(1);
    // Cada rama del UNION ALL conserva los filtros de acceso (2 veces cada uno).
    expect(sql.match(/c\.status = 'active'/g)).toHaveLength(2);
    expect(sql.match(/m\.status = 'active'/g)).toHaveLength(2);
    expect(sql.match(/mr\.status = 'active'/g)).toHaveLength(2);
    expect(sql.match(/mr\.clinic_id = m\.clinic_id/g)).toHaveLength(2);
    expect(sql.match(/mr\.membership_id = m\.id/g)).toHaveLength(2);
    expect(sql.match(/m\.user_id = \?/g)).toHaveLength(2);
    expect(sql).toMatch(/UNION ALL/);
    expect(sql).not.toMatch(/UNION\s+(?!ALL)/);
    expect(query.mock.calls[0][1]).toEqual([4, 4]);
    expect(out).toEqual([
      {
        membership_id: 7,
        clinic: { id: 11, name: 'Mia', code: null },
        roles: [
          { code: 'clinic_admin', name: 'Admin' },
          { code: 'dentist', name: 'Odontólogo' },
        ],
        permissions: ['clinic.members.read'],
      },
    ]);
  });

  it('resolve() scopes the query to the requested clinic and returns null without access', async () => {
    query.mockResolvedValueOnce([]);
    await expect(service.resolve(4, 2)).resolves.toBeNull();
    expect(
      String(query.mock.calls[0][0]).match(/AND m\.clinic_id = \?/g),
    ).toHaveLength(2);
    expect(query.mock.calls[0][1]).toEqual([4, 2, 4, 2]);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('maps ER_NO_SUCH_TABLE to ClinicSchemaMissingError', async () => {
    query.mockRejectedValueOnce(
      Object.assign(new Error('x'), { code: 'ER_NO_SUCH_TABLE' }),
    );
    await expect(service.activeMemberships(4)).rejects.toBeInstanceOf(
      ClinicSchemaMissingError,
    );
  });
});
