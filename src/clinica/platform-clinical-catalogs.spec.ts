import {
  ConflictException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PlatformAdminGuard } from '../identidad/guards/platform-admin.guard';
import { DentalFindingType } from './entities/dental-finding-type.entity';
import { ProcedureCatalog } from './entities/procedure-catalog.entity';
import { PlatformClinicalCatalogsController } from './platform-clinical-catalogs.controller';
import { PlatformClinicalCatalogsService } from './platform-clinical-catalogs.service';

describe('PlatformClinicalCatalogs', () => {
  it('protege el controlador con JwtAuthGuard y PlatformAdminGuard', () => {
    const guards = Reflect.getMetadata(
      GUARDS_METADATA,
      PlatformClinicalCatalogsController,
    ) as unknown[];
    expect(guards).toEqual(
      expect.arrayContaining([JwtAuthGuard, PlatformAdminGuard]),
    );
  });

  function makeService() {
    const findingsRows: Array<Record<string, unknown>> = [];
    const proceduresRows: Array<Record<string, unknown>> = [];
    let fId = 1;
    let pId = 1;

    const findingsRepo = {
      find: jest.fn(async () => findingsRows),
      findOne: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
        return (
          findingsRows.find((r) =>
            Object.entries(where).every(([k, v]) => r[k] === v),
          ) ?? null
        );
      }),
      create: jest.fn((data: Record<string, unknown>) => ({ ...data })),
      save: jest.fn(async (data: Record<string, unknown>) => {
        if (data.id) {
          const idx = findingsRows.findIndex((r) => r.id === data.id);
          if (idx >= 0) findingsRows[idx] = { ...findingsRows[idx], ...data };
          return findingsRows[idx];
        }
        const row = { ...data, id: fId++ };
        findingsRows.push(row);
        return row;
      }),
    };

    const proceduresRepo = {
      find: jest.fn(async () => proceduresRows),
      findOne: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
        return (
          proceduresRows.find((r) =>
            Object.entries(where).every(([k, v]) => r[k] === v),
          ) ?? null
        );
      }),
      create: jest.fn((data: Record<string, unknown>) => ({ ...data })),
      save: jest.fn(async (data: Record<string, unknown>) => {
        if (data.id) {
          const idx = proceduresRows.findIndex((r) => r.id === data.id);
          if (idx >= 0) proceduresRows[idx] = { ...proceduresRows[idx], ...data };
          return proceduresRows[idx];
        }
        const row = { ...data, id: pId++ };
        proceduresRows.push(row);
        return row;
      }),
    };

    const events = { record: jest.fn(async () => undefined) };
    const manager = {
      getRepository: jest.fn((entity: unknown) => {
        if (entity === DentalFindingType) return findingsRepo;
        if (entity === ProcedureCatalog) return proceduresRepo;
        throw new Error('Repositorio inesperado');
      }),
    };
    const ds = {
      transaction: jest.fn(async (cb: (m: unknown) => Promise<unknown>) =>
        cb(manager),
      ),
    };
    const service = new PlatformClinicalCatalogsService(
      ds as never,
      findingsRepo as never,
      proceduresRepo as never,
      events as never,
    );
    return { service, events };
  }

  it('crea, edita y desactiva hallazgos sin permitir códigos duplicados', async () => {
    const { service, events } = makeService();
    const created = await service.createFinding(
      {
        code: 'hipoplasia',
        name: 'Hipoplasia de esmalte',
        applies_to: 'surface',
        category: 'condition',
        color: '#aabbcc',
      },
      10,
    );
    expect(created).toMatchObject({
      code: 'hipoplasia',
      color: '#AABBCC',
      active: true,
    });

    await expect(
      service.createFinding(
        {
          code: 'hipoplasia',
          name: 'Duplicado',
          applies_to: 'tooth',
          category: 'other',
          color: '#112233',
        },
        10,
      ),
    ).rejects.toThrow(ConflictException);

    const updated = await service.updateFinding(
      created.id,
      { name: 'Hipoplasia leve' },
      10,
    );
    expect(updated.name).toBe('Hipoplasia leve');
    expect(updated.code).toBe('hipoplasia');

    const disabled = await service.setFindingStatus(created.id, false, 10);
    expect(disabled.active).toBe(false);
    expect(events.record).toHaveBeenCalledTimes(3);
  });

  it('valida hallazgo resultante al crear procedimientos y maneja 404 al editar inexistente', async () => {
    const { service } = makeService();
    const f = await service.createFinding(
      {
        code: 'resina_test',
        name: 'Resina test',
        applies_to: 'surface',
        category: 'restoration',
        color: '#1976D2',
      },
      10,
    );

    await expect(
      service.createProcedure(
        {
          code: 'proc_invalido',
          name: 'Proc inválido',
          requires: 'surface',
          default_price: 100000,
          result_finding_type_id: 999,
        },
        10,
      ),
    ).rejects.toThrow(UnprocessableEntityException);

    const proc = await service.createProcedure(
      {
        code: 'resina_simple',
        name: 'Resina simple',
        requires: 'surface',
        default_price: 250000,
        result_finding_type_id: f.id,
      },
      10,
    );
    expect(proc.result_finding_type_name).toBe('Resina test');
    expect(proc.default_price).toBe(250000);

    await expect(
      service.updateProcedure(999, { name: 'No existe' }, 10),
    ).rejects.toThrow(NotFoundException);
  });
});
