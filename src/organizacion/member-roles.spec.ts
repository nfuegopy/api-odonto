import {
  CanActivate,
  ExecutionContext,
  HttpStatus,
  INestApplication,
  ParseEnumPipe,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import request from 'supertest';
import type { App } from 'supertest/types';
import { UserPlatformRole } from '../identidad/entities/user-platform-role.entity';
import { ClinicInvitationsService } from './clinic-invitations.service';
import { ClinicMembersService } from './clinic-members.service';
import {
  GUARDS_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
} from '@nestjs/common/constants';
import { RequestMethod } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PlatformAdminGuard } from '../identidad/guards/platform-admin.guard';
import { PlatformClinicStaffController } from './clinic-invitations.controller';
import { INVITABLE_ROLE_CODES } from './clinic-invitations.service';
import { MemberRoleDto } from './dto/clinic-invitation.dto';
import { SECURITY_EVENT_TYPES } from '../identidad/security-events.service';

jest.mock('../common/guards/menu-rol.guard', () => ({
  MenuRolGuard: class {},
}));

describe('Multirrol — agregar/quitar roles de un miembro (plataforma)', () => {
  const proto = PlatformClinicStaffController.prototype as unknown as Record<
    string,
    object
  >;

  it('las rutas cuelgan del controlador protegido por JWT + platform_admin', () => {
    expect(
      Reflect.getMetadata(GUARDS_METADATA, PlatformClinicStaffController),
    ).toEqual([JwtAuthGuard, PlatformAdminGuard]);
    expect(Reflect.getMetadata(PATH_METADATA, proto.grantRole)).toBe(
      'members/:membershipId/roles',
    );
    expect(Reflect.getMetadata(METHOD_METADATA, proto.grantRole)).toBe(
      RequestMethod.POST,
    );
    expect(Reflect.getMetadata(PATH_METADATA, proto.revokeRole)).toBe(
      'members/:membershipId/roles/:roleCode/revoke',
    );
  });

  it('el DTO solo admite roles asignables (nunca staff_future)', async () => {
    const pipe = new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    });
    const body = (v: object) =>
      pipe.transform(v, { type: 'body', metatype: MemberRoleDto });
    await expect(body({ role_code: 'clinic_admin' })).resolves.toMatchObject({
      role_code: 'clinic_admin',
    });
    await expect(body({ role_code: 'staff_future' })).rejects.toBeDefined();
    await expect(
      body({ role_code: 'clinic_admin', clinic_id: 2 }),
    ).rejects.toBeDefined();
  });

  it('el rol de la URL se valida contra los roles asignables (400)', async () => {
    const pipe = new ParseEnumPipe<unknown>(
      INVITABLE_ROLE_CODES as unknown as Record<string, string>,
      {
        errorHttpStatusCode: HttpStatus.BAD_REQUEST,
      },
    );
    await expect(pipe.transform('dentist', { type: 'param' })).resolves.toBe(
      'dentist',
    );
    await expect(
      pipe.transform('platform_admin', { type: 'param' }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('los cambios de rol quedan en el catálogo de auditoría', () => {
    expect(SECURITY_EVENT_TYPES).toEqual(
      expect.arrayContaining([
        'membership.role_granted',
        'membership.role_revoked',
      ]),
    );
  });
});

/* HTTP con el PlatformAdminGuard REAL: la API decide, no la interfaz. JWT simulado
 * "Bearer user-<id>": 2 = platform_admin; 4 = odontólogo; 5 = clinic_admin (sin rol de plataforma). */
describe('Multirrol — seguridad HTTP de la gestión de roles', () => {
  let app: INestApplication<App>;
  const members = {
    grantRole: jest.fn().mockResolvedValue({ membership_id: 7 }),
    revokeRole: jest.fn().mockResolvedValue({ membership_id: 7 }),
    list: jest.fn(),
    revoke: jest.fn(),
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
      controllers: [PlatformClinicStaffController],
      providers: [
        PlatformAdminGuard,
        {
          provide: getRepositoryToken(UserPlatformRole),
          useValue: {
            count: ({ where }: { where: { user_id: number } }) =>
              Promise.resolve(where.user_id === 2 ? 1 : 0),
          },
        },
        { provide: ClinicInvitationsService, useValue: {} },
        { provide: ClinicMembersService, useValue: members },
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

  const grant = (user: number | null, membership = 7) => {
    const r = request(app.getHttpServer())
      .post(`/platform/clinics/11/members/${membership}/roles`)
      .send({ role_code: 'clinic_admin' });
    return user ? r.set('Authorization', `Bearer user-${user}`) : r;
  };
  const revoke = (user: number, code = 'dentist') =>
    request(app.getHttpServer())
      .post(`/platform/clinics/11/members/7/roles/${code}/revoke`)
      .set('Authorization', `Bearer user-${user}`);

  it('sin sesión: 401', async () => {
    await grant(null).expect(401);
    expect(members.grantRole).not.toHaveBeenCalled();
  });

  it('un clinic_admin no puede asignarse ni asignar roles (403, aun llamando a la API directamente)', async () => {
    await grant(5, 100000001).expect(403); // su propia membresía
    await grant(5).expect(403);
    await revoke(5).expect(403);
    expect(members.grantRole).not.toHaveBeenCalled();
    expect(members.revokeRole).not.toHaveBeenCalled();
  });

  it('un odontólogo sin rol de plataforma no administra roles (403)', async () => {
    await grant(4).expect(403);
    await revoke(4, 'clinic_admin').expect(403);
    expect(members.grantRole).not.toHaveBeenCalled();
  });

  it('platform_admin sí: la clínica y la membresía salen de la ruta y el actor del JWT', async () => {
    await grant(2).expect(200);
    expect(members.grantRole).toHaveBeenCalledWith(11, 7, 'clinic_admin', 2);
    await revoke(2).expect(200);
    expect(members.revokeRole).toHaveBeenCalledWith(11, 7, 'dentist', 2);
  });

  it('rol inválido o campos extra: 400 sin llegar al servicio', async () => {
    await request(app.getHttpServer())
      .post('/platform/clinics/11/members/7/roles')
      .set('Authorization', 'Bearer user-2')
      .send({ role_code: 'platform_admin' })
      .expect(400);
    await request(app.getHttpServer())
      .post('/platform/clinics/11/members/7/roles')
      .set('Authorization', 'Bearer user-2')
      .send({ role_code: 'dentist', user_id: 9 })
      .expect(400);
    await revoke(2, 'staff_future').expect(400);
    expect(members.grantRole).not.toHaveBeenCalled();
    expect(members.revokeRole).not.toHaveBeenCalled();
  });
});
