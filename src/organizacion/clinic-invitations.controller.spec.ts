import {
  CanActivate,
  ExecutionContext,
  INestApplication,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';
import { PlatformAdminGuard } from '../identidad/guards/platform-admin.guard';
import {
  PlatformClinicStaffController,
  PublicInvitationsController,
} from './clinic-invitations.controller';
import { ClinicInvitationsService } from './clinic-invitations.service';
import { ClinicMembersService } from './clinic-members.service';

jest.mock('../common/guards/menu-rol.guard', () => ({
  MenuRolGuard: class {},
}));

const invitations = {
  issue: jest.fn().mockResolvedValue({ id: 1 }),
  list: jest.fn().mockResolvedValue([]),
  resend: jest.fn().mockResolvedValue({ id: 1 }),
  revoke: jest.fn().mockResolvedValue({ id: 1 }),
  preview: jest.fn().mockResolvedValue({ clinic_name: 'A' }),
  accept: jest.fn().mockResolvedValue({ clinic_id: 11 }),
};
const members = {
  list: jest.fn().mockResolvedValue([]),
  revoke: jest.fn().mockResolvedValue({}),
};

/** "Bearer user-<id>" = sesión; "Bearer admin-<id>" = platform_admin. */
const userFrom = (req: { headers: Record<string, string> }) => {
  const m = /^Bearer (user|admin)-(\d+)$/.exec(req.headers.authorization ?? '');
  return m ? { id: Number(m[2]), admin: m[1] === 'admin' } : null;
};
class FakeJwt implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    const req = ctx
      .switchToHttp()
      .getRequest<{ headers: Record<string, string>; user?: unknown }>();
    const u = userFrom(req);
    if (!u) throw new UnauthorizedException();
    req.user = u;
    return true;
  }
}
class FakeOptionalJwt implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    const req = ctx
      .switchToHttp()
      .getRequest<{ headers: Record<string, string>; user?: unknown }>();
    req.user = userFrom(req);
    return true;
  }
}
class FakePlatformAdmin implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    return (
      (ctx.switchToHttp().getRequest<{ user?: { admin?: boolean } }>().user
        ?.admin ?? false) === true
    );
  }
}

let app: INestApplication<App>;
beforeAll(async () => {
  const ref = await Test.createTestingModule({
    controllers: [PlatformClinicStaffController, PublicInvitationsController],
    providers: [
      { provide: ClinicInvitationsService, useValue: invitations },
      { provide: ClinicMembersService, useValue: members },
    ],
  })
    .overrideGuard(JwtAuthGuard)
    .useClass(FakeJwt)
    .overrideGuard(PlatformAdminGuard)
    .useClass(FakePlatformAdmin)
    .overrideGuard(OptionalJwtAuthGuard)
    .useClass(FakeOptionalJwt)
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

const http = () => request(app.getHttpServer());
const ADMIN = 'Bearer admin-1';
const valid = {
  email: ' Nueva@Example.TEST ',
  nombre: 'Nora',
  apellido: 'Nueva',
  role_codes: ['clinic_admin', 'dentist'],
};

describe('Plataforma: invitaciones y miembros', () => {
  it('JwtAuthGuard y PlatformAdminGuard a nivel de controlador', () => {
    expect(
      Reflect.getMetadata(GUARDS_METADATA, PlatformClinicStaffController),
    ).toEqual([JwtAuthGuard, PlatformAdminGuard]);
  });

  it('401 sin sesión y 403 sin platform_admin, sin llamar al servicio', async () => {
    await http()
      .post('/platform/clinics/11/invitations')
      .send(valid)
      .expect(401);
    await http()
      .post('/platform/clinics/11/invitations')
      .set('Authorization', 'Bearer user-2')
      .send(valid)
      .expect(403);
    await http()
      .get('/platform/clinics/11/members')
      .set('Authorization', 'Bearer user-2')
      .expect(403);
    expect(invitations.issue).not.toHaveBeenCalled();
    expect(members.list).not.toHaveBeenCalled();
  });

  it('emite con la clínica de la ruta, correo normalizado y el actor de la sesión', async () => {
    await http()
      .post('/platform/clinics/11/invitations')
      .set('Authorization', ADMIN)
      .send(valid)
      .expect(201);
    expect(invitations.issue).toHaveBeenCalledWith(
      11,
      {
        email: 'nueva@example.test',
        nombre: 'Nora',
        apellido: 'Nueva',
        role_codes: ['clinic_admin', 'dentist'],
      },
      1,
    );
  });

  it.each([
    ['rol no invitable', { ...valid, role_codes: ['staff_future'] }],
    ['rol de plataforma', { ...valid, role_codes: ['platform_admin'] }],
    ['sin roles', { ...valid, role_codes: [] }],
    ['clinic_id en el cuerpo', { ...valid, clinic_id: 12 }],
    ['correo inválido', { ...valid, email: 'no-es-correo' }],
    ['nombre inválido con dígitos', { ...valid, nombre: 'Juan123' }],
    ['apellido inválido con símbolos', { ...valid, apellido: 'Pedro!!!' }],
    ['nombre en blanco', { ...valid, nombre: '   ' }],
  ])('400 por %s', async (_l, body) => {
    await http()
      .post('/platform/clinics/11/invitations')
      .set('Authorization', ADMIN)
      .send(body)
      .expect(400);
    expect(invitations.issue).not.toHaveBeenCalled();
  });

  it('ids no numéricos: 400; reenvío, revocación y revocar miembro usan la clínica de la ruta', async () => {
    await http()
      .post('/platform/clinics/x/invitations/1/resend')
      .set('Authorization', ADMIN)
      .expect(400);
    await http()
      .post('/platform/clinics/11/invitations/5/resend')
      .set('Authorization', ADMIN)
      .expect(200);
    await http()
      .post('/platform/clinics/11/invitations/5/revoke')
      .set('Authorization', ADMIN)
      .expect(200);
    await http()
      .post('/platform/clinics/11/members/9/revoke')
      .set('Authorization', ADMIN)
      .expect(200);
    expect(invitations.resend).toHaveBeenCalledWith(11, 5, 1);
    expect(invitations.revoke).toHaveBeenCalledWith(11, 5, 1);
    expect(members.revoke).toHaveBeenCalledWith(11, 9, 1);
    await http()
      .get('/platform/clinics/11/invitations?status=raro')
      .set('Authorization', ADMIN)
      .expect(400);
  });
});

describe('Público: vista previa y aceptación', () => {
  const TOKEN = 'T'.repeat(43);

  it('la aceptación usa sesión OPCIONAL y pasa el usuario de la sesión (o null)', async () => {
    expect(
      Reflect.getMetadata(
        GUARDS_METADATA,
        Object.getOwnPropertyDescriptor(
          PublicInvitationsController.prototype,
          'accept',
        )?.value as object,
      ),
    ).toEqual([OptionalJwtAuthGuard]);
    await http()
      .post('/auth/invitations/accept')
      .send({
        token: TOKEN,
        password: 'clave-larga-1',
        password_confirmation: 'clave-larga-1',
      })
      .expect(200);
    expect(invitations.accept).toHaveBeenLastCalledWith(
      TOKEN,
      'clave-larga-1',
      null,
    );
    await http()
      .post('/auth/invitations/accept')
      .set('Authorization', 'Bearer user-2')
      .send({ token: TOKEN })
      .expect(200);
    expect(invitations.accept).toHaveBeenLastCalledWith(TOKEN, undefined, 2);
  });

  it('400: token mal formado, confirmación distinta o contraseña corta; sin llamar al servicio', async () => {
    await http()
      .post('/auth/invitations/preview')
      .send({ token: 'corto' })
      .expect(400);
    await http()
      .post('/auth/invitations/accept')
      .send({
        token: TOKEN,
        password: 'clave-larga-1',
        password_confirmation: 'otra-cosa-22',
      })
      .expect(400);
    await http()
      .post('/auth/invitations/accept')
      .send({ token: TOKEN, password: 'corta', password_confirmation: 'corta' })
      .expect(400);
    await http()
      .post('/auth/invitations/accept')
      .send({ token: TOKEN, clinic_id: 12 })
      .expect(400);
    expect(invitations.accept).not.toHaveBeenCalled();
    expect(invitations.preview).not.toHaveBeenCalled();
  });
});
