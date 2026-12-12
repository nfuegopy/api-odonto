import {
  BadRequestException,
  ConflictException,
  ServiceUnavailableException,
  UnprocessableEntityException,
  type CallHandler,
  type ExecutionContext,
} from '@nestjs/common';
import { lastValueFrom, throwError } from 'rxjs';
import type { DataSource, EntityManager } from 'typeorm';
import { EmployeesService } from './employees.service';
import type { PersonasService } from './personas.service';
import { ClinicSchemaMissingInterceptor } from './schema-missing.interceptor';
import {
  RECEPTIONIST_PERMISSION_CODES,
  RECEPTIONIST_ROLE_CODE,
} from '../database/migrations/1800000000016-ReceptionistRole';
import { INVITABLE_ROLE_CODES } from '../organizacion/clinic-invitations.service';
import { ClinicEmployee } from '../organizacion/entities/clinic-employee.entity';
import { ClinicMembership } from '../organizacion/entities/clinic-membership.entity';
import { ClinicMembershipRole } from '../organizacion/entities/clinic-membership-role.entity';
import { ClinicPersona } from './entities/clinic-persona.entity';
import { Usuario } from '../gestion/usuarios/entities/usuario.entity';
import type { SecurityEventsService } from '../identidad/security-events.service';

describe('EmployeesService (H-04, H-06, H-10, H-11)', () => {
  const makeFixture = () => {
    const employees: Record<string, unknown>[] = [];
    const memberships: Record<string, unknown>[] = [];
    const membershipRoles: Record<string, unknown>[] = [];
    const personas: Record<string, unknown>[] = [];
    const users: Record<string, unknown>[] = [];
    const recordedEvents: Record<string, unknown>[] = [];

    const findMatch = (
      rows: Record<string, unknown>[],
      where: Record<string, unknown>,
    ) => rows.find((r) => Object.entries(where).every(([k, v]) => r[k] === v));

    const getRepo = (entity: unknown) => {
      if (entity === ClinicEmployee) {
        return {
          create: (d: Record<string, unknown>) => ({ ...d }),
          save: async (d: Record<string, unknown>) => {
            const row = {
              id: employees.length + 1,
              created_at: new Date('2026-12-12T12:00:00Z'),
              ...d,
            };
            employees.push(row);
            return row;
          },
          findOne: async ({ where }: { where: Record<string, unknown> }) =>
            findMatch(employees, where) ?? null,
          update: async (
            where: Record<string, unknown>,
            patch: Record<string, unknown>,
          ) => {
            const row = findMatch(employees, where);
            if (row) {
              for (const [k, v] of Object.entries(patch)) {
                row[k] =
                  typeof v === 'function'
                    ? (Number(row[k] ?? 0) + 1)
                    : v;
              }
            }
          },
          createQueryBuilder: () => {
            const qb = {
              where: () => qb,
              andWhere: () => qb,
              orderBy: () => qb,
              addOrderBy: () => qb,
              skip: () => qb,
              take: () => qb,
              getManyAndCount: async () => [employees, employees.length],
            };
            return qb;
          },
        };
      }
      if (entity === ClinicMembership) {
        return {
          findOne: async ({ where }: { where: Record<string, unknown> }) =>
            findMatch(memberships, where) ?? null,
          update: async (
            where: Record<string, unknown>,
            patch: Record<string, unknown>,
          ) => {
            const row = findMatch(memberships, where);
            if (row) {
              for (const [k, v] of Object.entries(patch)) {
                row[k] =
                  typeof v === 'function'
                    ? (Number(row[k] ?? 0) + 1)
                    : v;
              }
            }
          },
        };
      }
      if (entity === ClinicMembershipRole) {
        return {
          update: async (
            where: Record<string, unknown>,
            patch: Record<string, unknown>,
          ) => {
            for (const row of membershipRoles) {
              if (Object.entries(where).every(([k, v]) => row[k] === v)) {
                Object.assign(row, patch);
              }
            }
          },
        };
      }
      if (entity === Usuario) {
        return {
          update: async (
            where: Record<string, unknown>,
            patch: Record<string, unknown>,
          ) => {
            const row = findMatch(users, where);
            if (row) {
              for (const [k, v] of Object.entries(patch)) {
                row[k] =
                  typeof v === 'function'
                    ? (Number(row[k] ?? 0) + 1)
                    : v;
              }
            }
          },
        };
      }
      if (entity === ClinicPersona) {
        return {
          findOne: async ({ where }: { where: Record<string, unknown> }) =>
            findMatch(personas, where) ?? null,
          find: async () => personas,
        };
      }
      throw new Error(`Repo no simulado: ${String(entity)}`);
    };

    const manager = { getRepository: getRepo } as unknown as EntityManager;
    const ds = {
      getRepository: getRepo,
      transaction: async <T>(fn: (m: EntityManager) => Promise<T>) =>
        fn(manager),
    } as unknown as DataSource;

    const personasService = {
      find: jest.fn(async (_m, clinicId: number, id: number) => {
        const p = findMatch(personas, { clinic_id: clinicId, id });
        if (!p) throw new Error('Persona no encontrada');
        return p;
      }),
      create: jest.fn(async (_m, clinicId: number, dto: Record<string, unknown>) => {
        const p = { id: personas.length + 1, clinic_id: clinicId, ...dto };
        personas.push(p);
        return p;
      }),
      update: jest.fn(async () => undefined),
    } as unknown as PersonasService;

    const eventsService = {
      record: jest.fn(async (_m, ev: Record<string, unknown>) => {
        recordedEvents.push(ev);
      }),
    } as unknown as SecurityEventsService;

    const service = new EmployeesService(ds, personasService, eventsService);
    return {
      service,
      employees,
      memberships,
      membershipRoles,
      personas,
      users,
      recordedEvents,
    };
  };

  it('H-10/H-11: create audita employee.created y list devuelve { data, total, page, limit, totalPages }', async () => {
    const f = makeFixture();
    f.personas.push({
      id: 10,
      clinic_id: 1,
      nombre: 'Laura',
      apellido: 'Gómez',
      documento_tipo: 'ci',
      documento_numero: '4567890',
      fecha_nacimiento: null,
      telefono: null,
      email: null,
      direccion: null,
      ciudad: null,
      status: 'active',
    });

    const created = await f.service.create(
      1,
      { persona_id: 10, employee_code: 'rec-01' },
      99,
    );
    expect(created.employee_code).toBe('REC-01');
    expect(created.persona_id).toBe(10);
    expect(f.recordedEvents).toEqual([
      expect.objectContaining({
        event_type: 'employee.created',
        clinic_id: 1,
        actor_user_id: 99,
      }),
    ]);

    const list = await f.service.list(1, { page: 1, limit: 20 });
    expect(list).toEqual({
      data: [expect.objectContaining({ employee_code: 'REC-01' })],
      total: 1,
      page: 1,
      limit: 20,
      totalPages: 1,
    });
  });

  it('H-06: vincula persona_id a un empleado legado, rechaza persona sin persona_id (400) y rechaza reasignar (409)', async () => {
    const f = makeFixture();
    f.personas.push(
      { id: 10, clinic_id: 1, nombre: 'Ana', apellido: 'Paz', status: 'active' },
      { id: 11, clinic_id: 1, nombre: 'Otro', apellido: 'Caso', status: 'active' },
    );
    f.employees.push({
      id: 5,
      clinic_id: 1,
      persona_id: null,
      membership_id: null,
      employee_code: 'LEG-01',
      display_name: 'Legado Uno',
      status: 'active',
      created_at: new Date(),
    });

    // Sin persona vinculada, enviar dto.persona NO se ignora silenciosamente.
    await expect(
      f.service.update(
        1,
        5,
        { persona: { nombre: 'Ana', apellido: 'Paz' } },
        99,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Vinculación explícita a persona_id existente en la misma clínica.
    const linked = await f.service.update(1, 5, { persona_id: 10 }, 99);
    expect(linked.persona_id).toBe(10);
    expect(f.recordedEvents).toContainEqual(
      expect.objectContaining({
        event_type: 'employee.persona_linked',
        details: { employee_id: 5, persona_id: 10 },
      }),
    );

    // No se puede reasignar a otra persona.
    await expect(
      f.service.update(1, 5, { persona_id: 11 }, 99),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('H-04: desactivar empleado con membresía activa exige revoke_membership explícito y revoca solo esa clínica', async () => {
    const f = makeFixture();
    f.users.push({ id: 7, authz_version: 1 });
    f.memberships.push(
      { id: 20, clinic_id: 1, user_id: 7, status: 'active', authz_version: 1 },
      { id: 21, clinic_id: 2, user_id: 7, status: 'active', authz_version: 1 },
    );
    f.membershipRoles.push(
      { clinic_id: 1, membership_id: 20, status: 'active' },
      { clinic_id: 2, membership_id: 21, status: 'active' },
    );
    f.employees.push({
      id: 3,
      clinic_id: 1,
      persona_id: null,
      membership_id: 20,
      employee_code: 'EMP-03',
      display_name: 'Carlos',
      status: 'active',
      created_at: new Date(),
    });

    // Omitir decisión -> 422
    await expect(
      f.service.setStatus(1, 3, 'inactive', 99),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(f.employees[0].status).toBe('active');

    // Revocar explícitamente -> revoca clínica 1, deja intacta clínica 2, sube authz_version.
    const res = await f.service.setStatus(1, 3, 'inactive', 99, true);
    expect(res.status).toBe('inactive');
    expect(res.membership_revoked).toBe(true);
    expect(f.memberships[0].status).toBe('revoked');
    expect(f.memberships[0].authz_version).toBe(2);
    expect(f.memberships[1].status).toBe('active');
    expect(f.membershipRoles[0].status).toBe('revoked');
    expect(f.membershipRoles[1].status).toBe('active');
    expect(f.users[0].authz_version).toBe(2);
    expect(f.recordedEvents.map((e) => e.event_type)).toEqual([
      'membership.revoked',
      'employee.status_changed',
    ]);
  });

  it('H-04: revoke_membership=false desactiva la ficha laboral sin revocar la membresía', async () => {
    const f = makeFixture();
    f.users.push({ id: 7, authz_version: 1 });
    f.memberships.push({
      id: 20,
      clinic_id: 1,
      user_id: 7,
      status: 'active',
      authz_version: 1,
    });
    f.employees.push({
      id: 3,
      clinic_id: 1,
      persona_id: null,
      membership_id: 20,
      employee_code: 'EMP-03',
      display_name: 'Carlos',
      status: 'active',
      created_at: new Date(),
    });

    const res = await f.service.setStatus(1, 3, 'inactive', 99, false);
    expect(res.status).toBe('inactive');
    expect(res.membership_revoked).toBe(false);
    expect(f.memberships[0].status).toBe('active');
    expect(f.users[0].authz_version).toBe(1);
  });
});

describe('H-01: ClinicSchemaMissingInterceptor', () => {
  it('traduce ER_BAD_FIELD_ERROR y ER_NO_SUCH_TABLE a 503 genérico', async () => {
    const interceptor = new ClinicSchemaMissingInterceptor();
    for (const code of ['ER_NO_SUCH_TABLE', 'ER_BAD_FIELD_ERROR']) {
      const next = {
        handle: () =>
          throwError(() =>
            Object.assign(new Error('SQL fail'), { driverError: { code } }),
          ),
      } as CallHandler;
      await expect(
        lastValueFrom(interceptor.intercept({} as ExecutionContext, next)),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
    }
  });
});

describe('H-07: Rol de recepción (mínimo privilegio)', () => {
  it('incluye receptionist en roles invitables pero nunca staff_future', () => {
    expect(INVITABLE_ROLE_CODES).toContain(RECEPTIONIST_ROLE_CODE);
    expect(INVITABLE_ROLE_CODES).not.toContain('staff_future');
  });

  it('NO otorga permisos clínicos ni administración de roles/empleados', () => {
    const forbidden = [
      'clinic.records.read',
      'clinic.records.write',
      'clinic.professionals.write',
      'clinic.members.read',
      'clinic.patients.manage',
      'clinic.appointments.override_schedule',
      'clinic.settings.write',
    ];
    for (const perm of forbidden) {
      expect(RECEPTIONIST_PERMISSION_CODES).not.toContain(perm);
    }
    expect(RECEPTIONIST_PERMISSION_CODES).toEqual(
      expect.arrayContaining([
        'clinic.patients.read',
        'clinic.patients.create',
        'clinic.patients.update',
        'clinic.professionals.read',
        'clinic.appointments.read',
        'clinic.appointments.write',
        'clinic.appointments.manage_all',
      ]),
    );
  });
});
