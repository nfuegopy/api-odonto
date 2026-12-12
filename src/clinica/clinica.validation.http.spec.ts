import {
  CanActivate,
  ExecutionContext,
  INestApplication,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  ClinicAccessService,
  type ClinicContext,
} from '../organizacion/clinic-access.service';
import { ClinicContextGuard } from '../organizacion/guards/clinic-context.guard';
import {
  CLINIC_PERMISSIONS as P,
  ClinicPatientsController,
  ClinicProfessionalsController,
} from './clinica.controller';
import { PatientsService } from './patients.service';
import { ProfessionalsService } from './professionals.service';
import * as personValidators from '../common/validators/person.validators';

jest.mock('../common/guards/menu-rol.guard', () => ({
  MenuRolGuard: class {},
}));

class FakeJwtAuthGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest<{
      headers: Record<string, string | undefined>;
      user?: { id: number };
    }>();
    const auth = req.headers.authorization;
    if (!auth?.startsWith('Bearer ')) throw new UnauthorizedException();
    const id = Number(auth.slice(7));
    if (!Number.isInteger(id) || id < 1) throw new UnauthorizedException();
    req.user = { id };
    return true;
  }
}

describe('HTTP — Validación de personas, fechas Paraguay, aislamiento y roles', () => {
  let app: INestApplication<App>;

  const patients = {
    list: jest.fn().mockResolvedValue({ items: [], total: 0 }),
    get: jest.fn().mockResolvedValue({ id: 10 }),
    create: jest.fn().mockResolvedValue({ id: 10 }),
    update: jest.fn().mockResolvedValue({ id: 10 }),
    setStatus: jest.fn().mockResolvedValue({ id: 10, status: 'inactive' }),
  };

  const professionals = {
    list: jest.fn().mockResolvedValue({ items: [], total: 0 }),
    get: jest.fn().mockResolvedValue({ id: 20 }),
    create: jest.fn().mockResolvedValue({ id: 20 }),
    update: jest.fn().mockResolvedValue({ id: 20 }),
    setStatus: jest.fn().mockResolvedValue({ id: 20, status: 'inactive' }),
  };

  // user 1 = clinic_admin en clínica 1; user 2 = dentist en clínica 1; user 3 = platform_admin sin membresía
  const contexts = new Map<string, ClinicContext>([
    [
      '1:1',
      {
        clinic_id: 1,
        clinic_name: 'Clínica A',
        membership_id: 101,
        roles: ['clinic_admin'],
        permissions: [
          P.patientsRead,
          P.patientsCreate,
          P.patientsUpdate,
          P.patientsManage,
          P.professionalsRead,
          P.professionalsWrite,
        ],
      },
    ],
    [
      '2:1',
      {
        clinic_id: 1,
        clinic_name: 'Clínica A',
        membership_id: 102,
        roles: ['dentist'],
        permissions: [P.patientsRead, P.patientsUpdate, P.professionalsRead],
      },
    ],
  ]);

  const access = {
    resolve: jest.fn((userId: number, clinicId: number) =>
      Promise.resolve(contexts.get(`${userId}:${clinicId}`) ?? null),
    ),
  };

  beforeAll(async () => {
    const mod = await Test.createTestingModule({
      controllers: [ClinicPatientsController, ClinicProfessionalsController],
      providers: [
        ClinicContextGuard,
        { provide: ClinicAccessService, useValue: access },
        { provide: PatientsService, useValue: patients },
        { provide: ProfessionalsService, useValue: professionals },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useClass(FakeJwtAuthGuard)
      .compile();

    app = mod.createNestApplication();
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
    jest.restoreAllMocks();
  });

  const http = () => request(app.getHttpServer());

  describe('Creación con datos válidos', () => {
    it.each([
      ['José Antonio', 'Pérez', '1990-05-15'],
      ['María José', 'González', '2024-02-29'], // año bisiesto
      ['Ana-María', "O'Connor", '1905-01-01'], // sin límite arbitrario de edad máxima
      ['Ñandutí', 'López', null], // fecha opcional
    ])(
      'acepta paciente con nombre %s %s y fecha %s',
      async (nombre, apellido, fecha_nacimiento) => {
        await http()
          .post('/clinic/patients')
          .set('Authorization', 'Bearer 1')
          .set('X-Clinic-Id', '1')
          .send({
            persona: { nombre, apellido, fecha_nacimiento },
          })
          .expect(201);

        expect(patients.create).toHaveBeenCalledTimes(1);
      },
    );

    it('acepta profesional con nombres Unicode válidos sin fecha_nacimiento (compatibilidad)', async () => {
      await http()
        .post('/clinic/professionals')
        .set('Authorization', 'Bearer 1')
        .set('X-Clinic-Id', '1')
        .send({
          persona: { nombre: 'María José', apellido: "O'Connor" },
          especialidad: 'odontologia_general',
        })
        .expect(201);

      expect(professionals.create).toHaveBeenCalledTimes(1);
    });
  });

  describe('Creación y edición con nombres inválidos', () => {
    const invalidNames = ['Juan123', 'Pedro!!!', 'Ana@', '12345', '', '   '];

    it.each(invalidNames)(
      'POST /clinic/patients rechaza nombre inválido %p con 400 sin llamar al servicio',
      async (nombre) => {
        await http()
          .post('/clinic/patients')
          .set('Authorization', 'Bearer 1')
          .set('X-Clinic-Id', '1')
          .send({ persona: { nombre, apellido: 'López' } })
          .expect(400);
        expect(patients.create).not.toHaveBeenCalled();
      },
    );

    it.each(invalidNames)(
      'PATCH /clinic/patients/:id rechaza apellido inválido %p con 400 sin llamar al servicio',
      async (apellido) => {
        await http()
          .patch('/clinic/patients/10')
          .set('Authorization', 'Bearer 1')
          .set('X-Clinic-Id', '1')
          .send({ persona: { nombre: 'Ana', apellido } })
          .expect(400);
        expect(patients.update).not.toHaveBeenCalled();
      },
    );

    it.each(invalidNames)(
      'POST /clinic/professionals y PATCH /clinic/professionals/:id rechazan nombre inválido %p',
      async (nombre) => {
        await http()
          .post('/clinic/professionals')
          .set('Authorization', 'Bearer 1')
          .set('X-Clinic-Id', '1')
          .send({
            persona: { nombre, apellido: 'López' },
            especialidad: 'odontologia_general',
          })
          .expect(400);
        expect(professionals.create).not.toHaveBeenCalled();

        await http()
          .patch('/clinic/professionals/20')
          .set('Authorization', 'Bearer 1')
          .set('X-Clinic-Id', '1')
          .send({ persona: { nombre, apellido: 'López' } })
          .expect(400);
        expect(professionals.update).not.toHaveBeenCalled();
      },
    );
  });

  describe('Fechas de nacimiento: hoy, ayer, futuras, imposibles y cambio de día en Paraguay', () => {
    it('acepta fechas de hoy y ayer en Paraguay, y rechaza futuras', async () => {
      // Reloj fijo al mediodía de 2026-12-10 en Paraguay (UTC-3 -> 15:00Z).
      jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
      jest.setSystemTime(new Date('2026-12-10T15:00:00.000Z'));
      try {
        await http()
          .post('/clinic/patients')
          .set('Authorization', 'Bearer 1')
          .set('X-Clinic-Id', '1')
          .send({
            persona: {
              nombre: 'Ana',
              apellido: 'Hoy',
              fecha_nacimiento: '2026-12-10',
            },
          })
          .expect(201);

        await http()
          .post('/clinic/patients')
          .set('Authorization', 'Bearer 1')
          .set('X-Clinic-Id', '1')
          .send({
            persona: {
              nombre: 'Ana',
              apellido: 'Ayer',
              fecha_nacimiento: '2026-12-09',
            },
          })
          .expect(201);

        await http()
          .post('/clinic/patients')
          .set('Authorization', 'Bearer 1')
          .set('X-Clinic-Id', '1')
          .send({
            persona: {
              nombre: 'Ana',
              apellido: 'Futura',
              fecha_nacimiento: '2026-12-11',
            },
          })
          .expect(400);

        expect(patients.create).toHaveBeenCalledTimes(2);
      } finally {
        jest.useRealTimers();
      }
    });

    it('respeta el cambio de día en Paraguay (22:30 PY == 01:30 UTC del día siguiente)', async () => {
      // Simulamos reloj del sistema a las 22:30 del 2026-12-10 en Paraguay (2026-12-11T01:30:00Z en UTC)
      jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
      jest.setSystemTime(new Date('2026-12-11T01:30:00.000Z'));
      try {
        await http()
          .post('/clinic/patients')
          .set('Authorization', 'Bearer 1')
          .set('X-Clinic-Id', '1')
          .send({
            persona: {
              nombre: 'Ana',
              apellido: 'Paraguay',
              fecha_nacimiento: '2026-12-11',
            },
          })
          .expect(400);

        await http()
          .post('/clinic/patients')
          .set('Authorization', 'Bearer 1')
          .set('X-Clinic-Id', '1')
          .send({
            persona: {
              nombre: 'Ana',
              apellido: 'Paraguay',
              fecha_nacimiento: '2026-12-10',
            },
          })
          .expect(201);
      } finally {
        jest.useRealTimers();
      }
    });

    it.each([
      '2025-02-29',
      '2025-02-30',
      '2025-04-31',
      '2025-13-01',
      '1900-02-29',
    ])('rechaza fecha imposible %s con 400', async (fecha_nacimiento) => {
      await http()
        .post('/clinic/patients')
        .set('Authorization', 'Bearer 1')
        .set('X-Clinic-Id', '1')
        .send({
          persona: { nombre: 'Ana', apellido: 'López', fecha_nacimiento },
        })
        .expect(400);
      expect(patients.create).not.toHaveBeenCalled();
    });

    it('permite limpiar fecha_nacimiento con null en PATCH sin romper compatibilidad', async () => {
      await http()
        .patch('/clinic/patients/10')
        .set('Authorization', 'Bearer 1')
        .set('X-Clinic-Id', '1')
        .send({
          persona: {
            nombre: 'Ana',
            apellido: 'López',
            fecha_nacimiento: null,
          },
        })
        .expect(200);
      expect(patients.update).toHaveBeenCalledTimes(1);
    });
  });

  describe('Aislamiento de clínicas y autorización de roles', () => {
    it('rechaza acceso a clínica ajena (403) y clinic_id inyectado en el cuerpo (400)', async () => {
      await http()
        .post('/clinic/patients')
        .set('Authorization', 'Bearer 1')
        .set('X-Clinic-Id', '99')
        .send({ persona: { nombre: 'Ana', apellido: 'López' } })
        .expect(403);

      await http()
        .post('/clinic/patients')
        .set('Authorization', 'Bearer 1')
        .set('X-Clinic-Id', '1')
        .send({ clinic_id: 99, persona: { nombre: 'Ana', apellido: 'López' } })
        .expect(400);

      expect(patients.create).not.toHaveBeenCalled();
    });

    it('dentist puede editar pacientes (200) pero no crear pacientes ni escribir profesionales (403); platform_admin sin membresía recibe 403', async () => {
      await http()
        .patch('/clinic/patients/10')
        .set('Authorization', 'Bearer 2')
        .set('X-Clinic-Id', '1')
        .send({ persona: { nombre: 'Ana', apellido: 'López' } })
        .expect(200);

      await http()
        .post('/clinic/patients')
        .set('Authorization', 'Bearer 2')
        .set('X-Clinic-Id', '1')
        .send({ persona: { nombre: 'Ana', apellido: 'López' } })
        .expect(403);

      await http()
        .post('/clinic/professionals')
        .set('Authorization', 'Bearer 2')
        .set('X-Clinic-Id', '1')
        .send({
          persona: { nombre: 'Ana', apellido: 'López' },
          especialidad: 'odontologia_general',
        })
        .expect(403);

      await http()
        .post('/clinic/patients')
        .set('Authorization', 'Bearer 3')
        .set('X-Clinic-Id', '1')
        .send({ persona: { nombre: 'Ana', apellido: 'López' } })
        .expect(403);

      expect(patients.create).not.toHaveBeenCalled();
      expect(professionals.create).not.toHaveBeenCalled();
    });
  });
});
