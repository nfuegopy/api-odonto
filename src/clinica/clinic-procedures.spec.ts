import { DentistryGuard } from './dentistry.guard';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ClinicContextGuard } from '../organizacion/guards/clinic-context.guard';
import { ClinicProceduresController } from './clinic-procedures.controller';
import { ClinicProceduresService } from './clinic-procedures.service';
import { ClinicProcedure } from './entities/clinic-procedure.entity';
import { DentalFindingType } from './entities/dental-finding-type.entity';
import { ProcedureCatalog } from './entities/procedure-catalog.entity';

describe('ClinicProcedures (aislamiento multitenant y overrides)', () => {
  it('protege el controlador con JwtAuthGuard y ClinicContextGuard', () => {
    const guards = Reflect.getMetadata(
      GUARDS_METADATA,
      ClinicProceduresController,
    ) as unknown[];
    expect(guards).toEqual(
      expect.arrayContaining([
        JwtAuthGuard,
        ClinicContextGuard,
        DentistryGuard,
      ]),
    );
  });

  function makeEnv() {
    const globals: Array<Record<string, unknown>> = [
      {
        id: 1,
        code: 'consulta',
        name: 'Consulta y diagnóstico',
        requires: 'none',
        default_price: '150000',
        result_finding_type_id: null,
        active: true,
        sort_order: 10,
      },
    ];
    const findings: Array<Record<string, unknown>> = [
      {
        id: 10,
        code: 'restauracion_resina',
        name: 'Restauración de resina',
        applies_to: 'surface',
        category: 'restoration',
        color: '#1976D2',
        active: true,
        sort_order: 10,
      },
    ];
    const locals: Array<Record<string, unknown>> = [];
    let nextId = 1;

    const matches = (
      row: Record<string, unknown>,
      where: Record<string, unknown>,
    ) =>
      Object.entries(where).every(([k, v]) => {
        if (v && typeof v === 'object' && '_type' in v) {
          return row[k] === null || row[k] === undefined;
        }
        return row[k] === v;
      });

    const globalRepo = {
      find: jest.fn(() => Promise.resolve(globals)),
      findOne: jest.fn(({ where }: { where: Record<string, unknown> }) =>
        Promise.resolve(globals.find((r) => matches(r, where)) ?? null),
      ),
    };
    const findingRepo = {
      find: jest.fn(() => Promise.resolve(findings)),
      findOne: jest.fn(({ where }: { where: Record<string, unknown> }) =>
        Promise.resolve(findings.find((r) => matches(r, where)) ?? null),
      ),
    };
    const clinicRepo = {
      find: jest.fn(({ where }: { where: Record<string, unknown> }) =>
        Promise.resolve(locals.filter((r) => matches(r, where))),
      ),
      findOne: jest.fn(({ where }: { where: Record<string, unknown> }) =>
        Promise.resolve(locals.find((r) => matches(r, where)) ?? null),
      ),
      create: jest.fn((data: Record<string, unknown>) => ({ ...data })),
      save: jest.fn((data: Record<string, unknown>) => {
        if (data.id) {
          const idx = locals.findIndex((r) => r.id === data.id);
          locals[idx] = { ...locals[idx], ...data };
          return Promise.resolve(locals[idx]);
        }
        const row = { ...data, id: nextId++ };
        locals.push(row);
        return Promise.resolve(row);
      }),
    };
    const events = { record: jest.fn(() => Promise.resolve(undefined)) };
    const manager = {
      getRepository: jest.fn((entity: unknown) => {
        if (entity === ProcedureCatalog) return globalRepo;
        if (entity === ClinicProcedure) return clinicRepo;
        if (entity === DentalFindingType) return findingRepo;
        throw new Error('Repositorio inesperado');
      }),
    };
    const ds = {
      transaction: jest.fn(async (cb: (m: unknown) => Promise<unknown>) =>
        cb(manager),
      ),
    };

    const service = new ClinicProceduresService(
      ds as never,
      globalRepo as never,
      clinicRepo as never,
      findingRepo as never,
      events as never,
    );
    return { service, globals, events };
  }

  it('override en clínica A no altera el precio global ni la vista de clínica B', async () => {
    const { service, globals, events } = makeEnv();

    await service.upsertGlobalOverride(
      1,
      1,
      { default_price: 220000, name: 'Consulta Especial Clínica A' },
      100,
    );

    expect(globals[0].default_price).toBe('150000');

    const vistaA = await service.listEffective(1);
    const vistaB = await service.listEffective(2);

    expect(vistaA[0]).toMatchObject({
      source: 'override',
      default_price: 220000,
      global_default_price: 150000,
      name: 'Consulta Especial Clínica A',
    });
    expect(vistaB[0]).toMatchObject({
      source: 'global',
      default_price: 150000,
      global_default_price: 150000,
      name: 'Consulta y diagnóstico',
    });
    expect(events.record).toHaveBeenCalledTimes(1);
  });

  it('impide modificar o desactivar procedimientos de otra clínica (404 cruzado)', async () => {
    const { service } = makeEnv();

    const createdA = await service.createCustom(
      1,
      {
        code: 'laser_a',
        name: 'Blanqueamiento láser A',
        requires: 'none',
        default_price: 900000,
      },
      100,
    );

    await expect(
      service.updateCustom(
        2,
        createdA.clinic_procedure_id!,
        { name: 'Intento cruzado' },
        200,
      ),
    ).rejects.toThrow(NotFoundException);

    await expect(
      service.setStatus(2, createdA.clinic_procedure_id!, false, 200),
    ).rejects.toThrow(NotFoundException);
  });

  it('rechaza crear un procedimiento propio con el mismo código que uno global (409)', async () => {
    const { service } = makeEnv();
    await expect(
      service.createCustom(
        1,
        {
          code: 'consulta',
          name: 'Consulta duplicada',
          requires: 'none',
          default_price: 100000,
        },
        100,
      ),
    ).rejects.toThrow(ConflictException);
  });
});
