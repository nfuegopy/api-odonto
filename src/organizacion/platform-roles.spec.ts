import {
  BadRequestException,
  CanActivate,
  ConflictException,
  ExecutionContext,
  INestApplication,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { DataSource } from 'typeorm';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { UserPlatformRole } from '../identidad/entities/user-platform-role.entity';
import { PlatformAdminGuard } from '../identidad/guards/platform-admin.guard';
import type { SecurityEventsService } from '../identidad/security-events.service';
import {
  clinicRoleCodeFromName,
  isAssignableClinicRoleCode,
} from './clinic-role-codes';
import { ClinicMembershipRole } from './entities/clinic-membership-role.entity';
import { ClinicPermission } from './entities/clinic-permission.entity';
import { ClinicRolePermission } from './entities/clinic-role-permission.entity';
import { ClinicRole } from './entities/clinic-role.entity';
import { PlatformRolesController } from './platform-roles.controller';
import { PlatformRolesService } from './platform-roles.service';

describe('Códigos y dependencias de roles', () => {
  it('genera códigos estables desde el nombre', () => {
    expect(clinicRoleCodeFromName('Médico clínico')).toBe('medico_clinico');
    expect(clinicRoleCodeFromName('  2º Enfermero/a ')).toBe('enfermero_a');
    expect(clinicRoleCodeFromName('ñ'.repeat(100)).length).toBeLessThan(60);
    expect(clinicRoleCodeFromName('***')).toBe('rol');
  });

  it('nunca admite códigos reservados ni de plataforma', () => {
    expect(isAssignableClinicRoleCode('medico')).toBe(true);
    for (const c of ['platform_admin', 'staff_future', 'Medico', 'a b', '', 3])
      expect(isAssignableClinicRoleCode(c)).toBe(false);
  });
});

describe('PlatformRolesService', () => {
  const perms = [
    { id: 1, code: 'clinic.patients.read', name: 'Ver pacientes' },
    { id: 2, code: 'clinic.patients.create', name: 'Registrar pacientes' },
  ];
  type Row = Record<string, unknown> & { id: number };

  function setup() {
    const roles: Row[] = [
      { id: 1, code: 'receptionist', name: 'Recepción', description: null },
      { id: 2, code: 'staff_future', name: 'Reservado', description: null },
    ];
    const links = [
      { role_id: 1, permission_id: 1 },
      { role_id: 1, permission_id: 2 },
    ];
    const record = jest.fn().mockResolvedValue(undefined);
    const ids = (op: unknown) => (op as { value: unknown[] }).value;
    const repos = new Map<unknown, unknown>([
      [
        ClinicRole,
        {
          find: ({ where }: { where?: { name: string } } = {}) =>
            Promise.resolve(
              roles.filter((r) => !where || r.name === where.name),
            ),
          findOne: ({ where }: { where: { id: number } }) =>
            Promise.resolve(
              structuredClone(roles.find((r) => r.id === where.id)) ?? null,
            ),
          insert: (r: object) => {
            roles.push({ ...r, id: roles.length + 1 });
            return Promise.resolve({ identifiers: [{ id: roles.length }] });
          },
          update: ({ id }: { id: number }, v: object) =>
            Promise.resolve(
              Object.assign(roles.find((r) => r.id === id) as Row, v),
            ),
        },
      ],
      [
        ClinicPermission,
        {
          find: ({
            where,
          }: { where?: { code?: unknown; id?: unknown } } = {}) =>
            Promise.resolve(
              perms.filter((p) =>
                where?.code
                  ? ids(where.code).includes(p.code)
                  : where?.id
                    ? ids(where.id).includes(p.id)
                    : true,
              ),
            ),
          findOne: ({ where }: { where: { code: string } }) =>
            Promise.resolve(perms.find((p) => p.code === where.code) ?? null),
        },
      ],
      [
        ClinicRolePermission,
        {
          find: ({ where }: { where?: { role_id: number } } = {}) =>
            Promise.resolve(
              links
                .filter((l) => !where || l.role_id === where.role_id)
                .map((l) => ({
                  ...l,
                  permission: perms.find((p) => p.id === l.permission_id),
                })),
            ),
          insert: (rows: typeof links) => Promise.resolve(links.push(...rows)),
          delete: (w: { role_id: number; permission_id: unknown }) => {
            const gone = ids(w.permission_id);
            for (let i = links.length - 1; i >= 0; i--)
              if (
                links[i].role_id === w.role_id &&
                gone.includes(links[i].permission_id)
              )
                links.splice(i, 1);
            return Promise.resolve();
          },
        },
      ],
      [
        ClinicMembershipRole,
        {
          createQueryBuilder: () => {
            const qb: Record<string, unknown> = {
              getRawMany: () => Promise.resolve([{ role_id: '1', total: '3' }]),
            };
            for (const k of ['select', 'addSelect', 'where', 'groupBy'])
              qb[k] = () => qb;
            return qb;
          },
        },
      ],
    ]);
    const manager = { getRepository: (e: unknown) => repos.get(e) };
    const ds = {
      manager,
      transaction: (f: (m: unknown) => unknown) => f(manager),
    } as unknown as DataSource;
    return {
      roles,
      links,
      record,
      service: new PlatformRolesService(ds, {
        record,
      } as unknown as SecurityEventsService),
    };
  }

  it('lista los roles editables con permisos y miembros, sin el reservado', async () => {
    const { service } = setup();
    const { roles, permissions } = await service.catalog();
    expect(roles).toEqual([
      expect.objectContaining({
        code: 'receptionist',
        base: true,
        members: 3,
        permissions: perms.map((p) => p.code),
      }),
    ]);
    expect(permissions[1].requires).toEqual(['clinic.patients.read']);
  });

  it('crea un rol con código propio y lo audita', async () => {
    const { service, record } = setup();
    const r = await service.create(
      { name: 'Médico', permission_codes: ['clinic.patients.read'] },
      9,
    );
    expect(r).toMatchObject({ code: 'medico', base: false, members: 0 });
    expect(record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        event_type: 'role.created',
        actor_user_id: 9,
        details: { role: 'medico', added: ['clinic.patients.read'] },
      }),
    );
  });

  it('un nombre que generaría un código de plataforma recibe otro código', async () => {
    const { service } = setup();
    const r = await service.create(
      { name: 'Platform admin', permission_codes: ['clinic.patients.read'] },
      9,
    );
    expect(r.code).toBe('platform_admin_2');
  });

  it('edita nombre y permisos, conserva el código y audita las diferencias', async () => {
    const { service, record, links } = setup();
    const r = await service.update(
      1,
      { name: 'Mesa de entrada', permission_codes: ['clinic.patients.read'] },
      9,
    );
    expect(r).toMatchObject({ code: 'receptionist', name: 'Mesa de entrada' });
    expect(links).toEqual([{ role_id: 1, permission_id: 1 }]);
    expect(record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        event_type: 'role.updated',
        details: {
          role: 'receptionist',
          renamed: true,
          added: [],
          removed: ['clinic.patients.create'],
        },
      }),
    );
  });

  it('rechaza el rol reservado, nombres repetidos y permisos inválidos o incompletos', async () => {
    const { service, record } = setup();
    const ok = ['clinic.patients.read'];
    await expect(
      service.update(2, { name: 'X nuevo', permission_codes: ok }, 9),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      service.create({ name: 'Recepción', permission_codes: ok }, 9),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      service.create({ name: 'Nuevo', permission_codes: ['platform.all'] }, 9),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.create(
        { name: 'Nuevo', permission_codes: ['clinic.patients.create'] },
        9,
      ),
    ).rejects.toThrow(
      '"Registrar pacientes" necesita también "Ver pacientes".',
    );
    expect(record).not.toHaveBeenCalled();
  });
});

describe('HTTP /platform/roles con PlatformAdminGuard real', () => {
  let app: INestApplication<App>;
  const roles = {
    catalog: jest.fn().mockResolvedValue({ roles: [], permissions: [] }),
    create: jest.fn().mockResolvedValue({ id: 5 }),
    update: jest.fn().mockResolvedValue({ id: 5 }),
  };
  class FakeJwt implements CanActivate {
    canActivate(ctx: ExecutionContext) {
      const req = ctx
        .switchToHttp()
        .getRequest<{ headers: Record<string, string>; user?: unknown }>();
      const m = /^Bearer user-(\d+)$/.exec(req.headers.authorization ?? '');
      if (!m) throw new UnauthorizedException();
      req.user = { id: Number(m[1]) };
      return true;
    }
  }
  beforeAll(async () => {
    const ref = await Test.createTestingModule({
      controllers: [PlatformRolesController],
      providers: [
        PlatformAdminGuard,
        {
          provide: getRepositoryToken(UserPlatformRole),
          useValue: {
            count: ({ where }: { where: { user_id: number } }) =>
              Promise.resolve(where.user_id === 2 ? 1 : 0),
          },
        },
        { provide: PlatformRolesService, useValue: roles },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useClass(FakeJwt)
      .compile();
    app = ref.createNestApplication();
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
  beforeEach(() => jest.clearAllMocks());

  const body = {
    name: ' Médico  clínico ',
    permission_codes: ['clinic.patients.read'],
  };
  const post = (user: number, data: object) =>
    request(app.getHttpServer())
      .post('/platform/roles')
      .set('Authorization', `Bearer user-${user}`)
      .send(data);

  it('401 sin sesión y 403 sin platform_admin', async () => {
    await request(app.getHttpServer()).get('/platform/roles').expect(401);
    await post(5, body).expect(403);
    await request(app.getHttpServer())
      .patch('/platform/roles/1')
      .set('Authorization', 'Bearer user-5')
      .send(body)
      .expect(403);
    expect(roles.create).not.toHaveBeenCalled();
    expect(roles.update).not.toHaveBeenCalled();
  });

  it('platform_admin crea y edita con el nombre normalizado', async () => {
    await post(2, body).expect(201);
    expect(roles.create).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Médico clínico' }),
      2,
    );
    await request(app.getHttpServer())
      .patch('/platform/roles/7')
      .set('Authorization', 'Bearer user-2')
      .send(body)
      .expect(200);
    expect(roles.update).toHaveBeenCalledWith(7, expect.anything(), 2);
  });

  it('400 si faltan datos o el cliente intenta fijar el código', async () => {
    await post(2, { ...body, name: '  ' }).expect(400);
    await post(2, { ...body, permission_codes: [] }).expect(400);
    await post(2, { ...body, code: 'platform_admin' }).expect(400);
    expect(roles.create).not.toHaveBeenCalled();
  });
});
