/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- resultados de pipe/query sin tipar en pruebas */
import {
  GUARDS_METADATA,
  INTERCEPTORS_METADATA,
} from '@nestjs/common/constants';
import { lastValueFrom, throwError } from 'rxjs';
import {
  ServiceUnavailableException,
  type CallHandler,
  type ExecutionContext,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ClinicContextGuard } from '../organizacion/guards/clinic-context.guard';
import { REQUIRED_CLINIC_PERMISSIONS } from '../organizacion/decorators/require-clinic-permission.decorator';
import {
  CLINIC_PERMISSIONS as P,
  ClinicAppointmentsController,
  ClinicPatientsController,
  ClinicPersonasController,
  ClinicProfessionalsController,
  ClinicSchedulesController,
  ClinicAgendaSettingsController,
  ClinicRecordsController,
} from './clinica.controller';
import { ClinicSchemaMissingInterceptor } from './schema-missing.interceptor';
import { ValidationPipe } from '@nestjs/common';
import { CreatePatientDto, CreateAppointmentDto } from './dto/clinica.dto';
import { TurnoIdsQueryDto } from './dto/clinical-records.dto';

jest.mock('../common/guards/menu-rol.guard', () => ({
  MenuRolGuard: class {},
}));

const controllers = [
  ClinicPersonasController,
  ClinicPatientsController,
  ClinicProfessionalsController,
  ClinicAppointmentsController,
  ClinicSchedulesController,
  ClinicAgendaSettingsController,
  ClinicRecordsController,
];
/** Ayudantes internos (no son rutas). */
const HELPERS = new Set(['constructor', 'scope', 'actor']);

const perm = (ctrl: object, method: string) =>
  Reflect.getMetadata(
    REQUIRED_CLINIC_PERMISSIONS,
    (ctrl as Record<string, object>)[method],
  ) as string[] | undefined;

describe('V2/V3 controllers — guards and permissions', () => {
  it.each(controllers)(
    '%p runs JwtAuthGuard then ClinicContextGuard and maps missing tables',
    (c) => {
      expect(Reflect.getMetadata(GUARDS_METADATA, c)).toEqual([
        JwtAuthGuard,
        ClinicContextGuard,
      ]);
      expect(Reflect.getMetadata(INTERCEPTORS_METADATA, c)).toEqual([
        ClinicSchemaMissingInterceptor,
      ]);
    },
  );

  it('every handler requires a clinic permission (reads vs writes)', () => {
    const expected: Array<[object, string, string]> = [
      [ClinicPersonasController.prototype, 'candidates', P.patientsRead],
      [ClinicPatientsController.prototype, 'list', P.patientsRead],
      [ClinicPatientsController.prototype, 'get', P.patientsRead],
      [ClinicPatientsController.prototype, 'create', P.patientsCreate],
      [ClinicPatientsController.prototype, 'update', P.patientsUpdate],
      [ClinicPatientsController.prototype, 'setStatus', P.patientsManage],
      [ClinicProfessionalsController.prototype, 'list', P.professionalsRead],
      [ClinicProfessionalsController.prototype, 'get', P.professionalsRead],
      [ClinicProfessionalsController.prototype, 'create', P.professionalsWrite],
      [ClinicProfessionalsController.prototype, 'update', P.professionalsWrite],
      [
        ClinicProfessionalsController.prototype,
        'setStatus',
        P.professionalsWrite,
      ],
      [ClinicAppointmentsController.prototype, 'list', P.appointmentsRead],
      [ClinicAppointmentsController.prototype, 'get', P.appointmentsRead],
      [ClinicAppointmentsController.prototype, 'describe', P.appointmentsRead],
      [
        ClinicAppointmentsController.prototype,
        'availability',
        P.appointmentsRead,
      ],
      [ClinicSchedulesController.prototype, 'get', P.professionalsRead],
      [ClinicSchedulesController.prototype, 'replace', P.professionalsWrite],
      [ClinicAgendaSettingsController.prototype, 'get', P.appointmentsRead],
      [ClinicAgendaSettingsController.prototype, 'save', P.settingsWrite],
      [ClinicRecordsController.prototype, 'record', P.recordsRead],
      [ClinicRecordsController.prototype, 'byAppointments', P.recordsRead],
      [ClinicRecordsController.prototype, 'background', P.recordsWrite],
      [ClinicRecordsController.prototype, 'createConsultation', P.recordsWrite],
      [ClinicRecordsController.prototype, 'updateConsultation', P.recordsWrite],
      [ClinicRecordsController.prototype, 'complete', P.recordsWrite],
      [ClinicRecordsController.prototype, 'void', P.recordsWrite],
      ...(
        [
          'create',
          'reschedule',
          'confirm',
          'cancel',
          'attended',
          'noShow',
        ] as const
      ).map(
        (m) =>
          [ClinicAppointmentsController.prototype, m, P.appointmentsWrite] as [
            object,
            string,
            string,
          ],
      ),
    ];
    for (const [proto, method, permission] of expected)
      expect(perm(proto, method)).toEqual([permission]);
    // Ningún handler queda sin permiso declarado.
    for (const c of controllers)
      for (const m of Object.getOwnPropertyNames(c.prototype).filter(
        (n) => !HELPERS.has(n),
      ))
        expect(perm(c.prototype, m)).toBeDefined();
  });
});

describe('V2/V3 DTOs', () => {
  const pipe = new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  const body = <T>(metatype: new () => T, value: object) =>
    pipe.transform(value, { type: 'body', metatype });

  it('rejects a clinic_id sent by the client', async () => {
    await expect(
      body(CreatePatientDto, {
        clinic_id: 2,
        persona: { nombre: 'A', apellido: 'B' },
      }),
    ).rejects.toBeDefined();
  });

  it('normalizes the document and requires names', async () => {
    const dto = await body(CreatePatientDto, {
      persona: {
        nombre: ' Ana ',
        apellido: 'Gómez',
        documento_numero: '1.234.567',
      },
    });
    expect(dto.persona).toMatchObject({
      nombre: 'Ana',
      documento_numero: '1234567',
    });
    await expect(
      body(CreatePatientDto, { persona: { nombre: '', apellido: 'X' } }),
    ).rejects.toBeDefined();
  });

  it('appointments need an explicit time zone and a bounded duration', async () => {
    const ok = {
      paciente_id: 1,
      profesional_id: 1,
      starts_at: '2026-12-11T09:00:00-03:00',
      duracion_min: 30,
    };
    await expect(body(CreateAppointmentDto, ok)).resolves.toBeDefined();
    await expect(
      body(CreateAppointmentDto, { ...ok, starts_at: '2026-12-11T09:00:00' }),
    ).rejects.toBeDefined();
    await expect(
      body(CreateAppointmentDto, { ...ok, duracion_min: 600 }),
    ).rejects.toBeDefined();
  });
});

describe('ClinicSchemaMissingInterceptor', () => {
  it('turns ER_NO_SUCH_TABLE into 503 and passes other errors through', async () => {
    const i = new ClinicSchemaMissingInterceptor();
    const handler = (e: unknown): CallHandler => ({
      handle: () => throwError(() => e),
    });
    await expect(
      lastValueFrom(
        i.intercept(
          {} as ExecutionContext,
          handler({ code: 'ER_NO_SUCH_TABLE' }),
        ),
      ),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    const other = new Error('x');
    await expect(
      lastValueFrom(i.intercept({} as ExecutionContext, handler(other))),
    ).rejects.toBe(other);
  });
});

describe('Agenda — consultas por turnos', () => {
  const pipe = new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  const query = (value: object) =>
    pipe.transform(value, { type: 'query', metatype: TurnoIdsQueryDto });

  it('acepta ids separados por coma y rechaza valores inválidos o excesivos', async () => {
    await expect(query({ ids: '49,65' })).resolves.toEqual({ ids: [49, 65] });
    await expect(query({ ids: '49,abc' })).rejects.toBeDefined();
    await expect(query({ ids: '0' })).rejects.toBeDefined();
    await expect(
      query({ ids: Array.from({ length: 201 }, (_, i) => i + 1).join(',') }),
    ).rejects.toBeDefined();
  });
});
