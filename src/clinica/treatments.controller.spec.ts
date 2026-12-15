import { DentistryGuard } from './dentistry.guard';
import {
  GUARDS_METADATA,
  INTERCEPTORS_METADATA,
} from '@nestjs/common/constants';
import { ValidationPipe } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ClinicContextGuard } from '../organizacion/guards/clinic-context.guard';
import { REQUIRED_CLINIC_PERMISSIONS } from '../organizacion/decorators/require-clinic-permission.decorator';
import { CLINIC_PERMISSIONS as P } from './clinica.controller';
import { ClinicTreatmentsController } from './treatments.controller';
import { ClinicSchemaMissingInterceptor } from './schema-missing.interceptor';
import {
  AddPlanItemDto,
  ItemPriceDto,
  CreateDiagnosisDto,
  CreatePlanDto,
  DecidePlanDto,
  DiagnosisStatusDto,
  ItemStatusDto,
  RequiredReasonDto,
  UpdatePlanDto,
} from './dto/treatments.dto';
import {
  DENTAL_FINDING_TYPES_SEED,
  PROCEDURE_CATALOG_SEED,
} from './clinical-catalogs';

jest.mock('../common/guards/menu-rol.guard', () => ({
  MenuRolGuard: class {},
}));

const perm = (method: string) =>
  Reflect.getMetadata(
    REQUIRED_CLINIC_PERMISSIONS,
    (ClinicTreatmentsController.prototype as unknown as Record<string, object>)[
      method
    ],
  ) as string[] | undefined;

describe('V6 treatments controller', () => {
  it('JwtAuthGuard → ClinicContextGuard y 503 sin tablas', () => {
    expect(
      Reflect.getMetadata(GUARDS_METADATA, ClinicTreatmentsController),
    ).toEqual([JwtAuthGuard, ClinicContextGuard, DentistryGuard]);
    expect(
      Reflect.getMetadata(INTERCEPTORS_METADATA, ClinicTreatmentsController),
    ).toEqual([ClinicSchemaMissingInterceptor]);
  });

  it('lecturas con records.read; toda escritura con records.write', () => {
    const reads = new Set(['catalog', 'overview']);
    const methods = Object.getOwnPropertyNames(
      ClinicTreatmentsController.prototype,
    ).filter((n) => n !== 'constructor');
    expect(methods).toHaveLength(14);
    for (const m of methods)
      expect(perm(m)).toEqual([reads.has(m) ? P.recordsRead : P.recordsWrite]);
  });
});

describe('V6 DTOs', () => {
  const pipe = new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  const body = <T>(metatype: new () => T, value: object) =>
    pipe.transform(value, { type: 'body', metatype }) as Promise<T>;
  const rejects = (metatype: new () => unknown, value: object) =>
    expect(body(metatype, value)).rejects.toBeDefined();

  it('no acepta clínica, paciente, profesional ni importes calculados del cliente', async () => {
    await rejects(CreatePlanDto, { titulo: 'x', profesional_id: 3 });
    await rejects(CreateDiagnosisDto, { descripcion: 'x', paciente_id: 3 });
    await rejects(AddPlanItemDto, { procedure_code: 'resina', subtotal: 1 });
    await body(AddPlanItemDto, { procedure_code: 'local:42' });
    await rejects(AddPlanItemDto, { procedure_code: 'local:0' });
    await rejects(ItemPriceDto, { precio_unitario: -1 });
    await rejects(ItemPriceDto, { precio_unitario: 1.5 });
    await rejects(ItemPriceDto, { precio_unitario: 0, subtotal: 0 });
    await rejects(UpdatePlanDto, { total: 1 });
    await rejects(UpdatePlanDto, { moneda: 'USD' });
  });

  it('estados con listas cerradas y motivos obligatorios', async () => {
    await rejects(DiagnosisStatusDto, { status: 'voided' });
    await expect(
      body(DiagnosisStatusDto, { status: 'resolved' }),
    ).resolves.toMatchObject({ status: 'resolved' });
    await rejects(DecidePlanDto, { decision: 'maybe' });
    await rejects(ItemStatusDto, { status: 'done' });
    await rejects(RequiredReasonDto, { motivo: '' });
  });

  it('presupuesto: guaraníes enteros no negativos, cantidad acotada, fecha ISO', async () => {
    const it = await body(AddPlanItemDto, {
      procedure_code: 'resina',
      pieza: 36,
      superficie: 'd',
      precio_unitario: '250000',
      cantidad: '2',
      fecha_prevista: '2026-12-20',
    });
    expect(it).toMatchObject({
      precio_unitario: 250000,
      cantidad: 2,
      superficie: 'D',
    });
    await rejects(AddPlanItemDto, {
      procedure_code: 'resina',
      precio_unitario: 1.5,
    });
    await rejects(AddPlanItemDto, {
      procedure_code: 'resina',
      precio_unitario: -1,
    });
    await rejects(AddPlanItemDto, { procedure_code: 'resina', cantidad: 0 });
    await rejects(AddPlanItemDto, {
      procedure_code: 'resina',
      fecha_prevista: '20/12/2026',
    });
    await rejects(UpdatePlanDto, { descuento: -5 });
    await expect(
      body(UpdatePlanDto, { descuento: 0, observaciones: '' }),
    ).resolves.toMatchObject({ descuento: 0, observaciones: null });
  });
});

describe('catálogos iniciales', () => {
  it('códigos únicos, colores válidos, una sola ausencia y resultados existentes', () => {
    const codes = new Set(DENTAL_FINDING_TYPES_SEED.map((f) => f.code));
    expect(codes.size).toBe(DENTAL_FINDING_TYPES_SEED.length);
    expect(
      DENTAL_FINDING_TYPES_SEED.every((f) => /^#[0-9A-F]{6}$/i.test(f.color)),
    ).toBe(true);
    expect(DENTAL_FINDING_TYPES_SEED.filter((f) => f.is_absence)).toHaveLength(
      1,
    );
    expect(new Set(PROCEDURE_CATALOG_SEED.map((p) => p.code)).size).toBe(
      PROCEDURE_CATALOG_SEED.length,
    );
    for (const p of PROCEDURE_CATALOG_SEED) {
      expect(Number.isInteger(p.default_price) && p.default_price >= 0).toBe(
        true,
      );
      if (!p.result) continue;
      expect(codes.has(p.result)).toBe(true);
      expect(p.requires).not.toBe('none');
      const r = DENTAL_FINDING_TYPES_SEED.find((f) => f.code === p.result);
      if (r?.applies_to === 'surface') expect(p.requires).toBe('surface');
    }
  });
});
