import { ValidationPipe } from '@nestjs/common';
import {
  GUARDS_METADATA,
  INTERCEPTORS_METADATA,
} from '@nestjs/common/constants';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Periodontogram1800000000022 } from '../database/migrations/1800000000022-Periodontogram';
import { REQUIRED_CLINIC_PERMISSIONS } from '../organizacion/decorators/require-clinic-permission.decorator';
import { ClinicContextGuard } from '../organizacion/guards/clinic-context.guard';
import { CLINIC_PERMISSIONS as P } from './clinica.controller';
import { DentistryGuard } from './dentistry.guard';
import {
  CreatePeriodontogramDto,
  PerioToothDto,
  SavePeriodontogramDto,
  VoidPeriodontogramDto,
} from './dto/periodontogram.dto';
import { ClinicPeriodontogramController } from './periodontogram.controller';
import {
  attachmentLevel,
  furcationEntries,
  normalizeTeeth,
} from './periodontogram.rules';
import { ClinicSchemaMissingInterceptor } from './schema-missing.interceptor';

jest.mock('../common/guards/menu-rol.guard', () => ({
  MenuRolGuard: class {},
}));

const perm = (method: string) =>
  Reflect.getMetadata(
    REQUIRED_CLINIC_PERMISSIONS,
    (
      ClinicPeriodontogramController.prototype as unknown as Record<
        string,
        object
      >
    )[method],
  ) as string[] | undefined;

const tooth = (extra: Partial<PerioToothDto> = {}): PerioToothDto => ({
  pieza: 16,
  estado: 'presente',
  sitios: [],
  ...extra,
});

describe('periodontogram controller', () => {
  it('sesión, clínica, área Odontología y 503 sin tablas', () => {
    expect(
      Reflect.getMetadata(GUARDS_METADATA, ClinicPeriodontogramController),
    ).toEqual([JwtAuthGuard, ClinicContextGuard, DentistryGuard]);
    expect(
      Reflect.getMetadata(
        INTERCEPTORS_METADATA,
        ClinicPeriodontogramController,
      ),
    ).toEqual([ClinicSchemaMissingInterceptor]);
  });

  it('permisos propios en todas las rutas; no hay borrado', () => {
    for (const m of ['list', 'view'])
      expect(perm(m)).toEqual([P.periodontogramRead]);
    for (const m of ['create', 'save', 'finalize', 'void'])
      expect(perm(m)).toEqual([P.periodontogramWrite]);
    expect(
      Object.getOwnPropertyNames(ClinicPeriodontogramController.prototype),
    ).toHaveLength(7);
  });

  it('la migración no se puede revertir (preserva evaluaciones)', () => {
    expect(() => new Periodontogram1800000000022().down()).toThrow(/bloqueada/);
  });
});

describe('periodontogram DTOs', () => {
  const pipe = new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  const body = <T>(metatype: new () => T, value: object) =>
    pipe.transform(value, { type: 'body', metatype }) as Promise<T>;
  const rejects = (metatype: new () => unknown, value: object) =>
    expect(body(metatype, value)).rejects.toBeDefined();
  const save = (piezas: unknown[], extra: object = {}) => ({
    version: 1,
    evaluado_at: '2026-12-15T10:00:00-03:00',
    piezas,
    ...extra,
  });
  const site = (extra: object) => ({
    pieza: 16,
    estado: 'presente',
    sitios: [{ sitio: 'MV', ...extra }],
  });

  it('no acepta clínica, paciente ni profesional del cliente', async () => {
    await rejects(CreatePeriodontogramDto, { clinic_id: 2 });
    await rejects(CreatePeriodontogramDto, { profesional_id: 2 });
    await rejects(SavePeriodontogramDto, save([], { paciente_id: 2 }));
  });

  it('conserva la diferencia entre 0, false y no registrado', async () => {
    const dto = await body(
      SavePeriodontogramDto,
      save([site({ sondaje: 0, recesion: null, sangrado: false })]),
    );
    expect(dto.piezas[0].sitios[0]).toMatchObject({
      sondaje: 0,
      recesion: null,
      sangrado: false,
    });
    expect(dto.piezas[0].sitios[0].placa).toBeUndefined();
    for (const bad of [
      { sondaje: '' },
      { sondaje: '3' },
      { sondaje: false },
      { sangrado: 0 },
    ])
      await rejects(SavePeriodontogramDto, save([site(bad)]));
  });

  it('rangos, sitios y repetidos', async () => {
    for (const bad of [
      { sondaje: -1 },
      { sondaje: 21 },
      { sondaje: 2.5 },
      { recesion: -11 },
      { sitio: 'X' },
      { nic: 4 },
    ])
      await rejects(SavePeriodontogramDto, save([site(bad)]));
    await rejects(
      SavePeriodontogramDto,
      save([site({ sondaje: 1 }), site({ sondaje: 2 })]),
    );
    await rejects(
      SavePeriodontogramDto,
      save([
        {
          pieza: 16,
          estado: 'presente',
          sitios: [{ sitio: 'MV' }, { sitio: 'MV' }],
        },
      ]),
    );
  });

  it('la fecha exige zona horaria y la anulación exige motivo', async () => {
    await rejects(CreatePeriodontogramDto, {
      evaluado_at: '2026-12-15T10:00:00',
    });
    await rejects(VoidPeriodontogramDto, { motivo: '   ' });
  });
});

describe('periodontogram rules', () => {
  it('NIC = sondaje + recesión, solo con ambos datos y en dientes', () => {
    expect(attachmentLevel('presente', 4, 2)).toBe(6);
    expect(attachmentLevel('presente', 4, -2)).toBe(2);
    expect(attachmentLevel('presente', 0, 0)).toBe(0);
    expect(attachmentLevel('presente', 4, null)).toBeNull();
    expect(attachmentLevel('presente', null, 2)).toBeNull();
    expect(attachmentLevel('implante', 4, 2)).toBeNull();
  });

  it('entradas de furcación por pieza', () => {
    expect(furcationEntries(16)).toEqual(['furca_v', 'furca_m', 'furca_d']);
    expect(furcationEntries(36)).toEqual(['furca_v', 'furca_l']);
    expect(furcationEntries(24)).toEqual(['furca_m', 'furca_d']);
    expect(furcationEntries(34)).toEqual([]);
    expect(furcationEntries(11)).toEqual([]);
  });

  it('omite lo vacío, conserva ausentes y los ceros', () => {
    const out = normalizeTeeth([
      tooth({ pieza: 21, estado: 'ausente' }),
      tooth({ pieza: 11, sitios: [{ sitio: 'V' }] }),
      tooth({
        pieza: 12,
        sitios: [{ sitio: 'V', sondaje: 0 }, { sitio: 'L' }],
      }),
    ]);
    expect(out.map((p) => p.pieza)).toEqual([12, 21]);
    expect(out[0].sitios).toEqual([{ sitio: 'V', sondaje: 0 }]);
  });

  it.each([
    ['pieza temporal', tooth({ pieza: 55, nota: 'x' })],
    ['pieza inexistente', tooth({ pieza: 19, nota: 'x' })],
    [
      'ausente con medición',
      tooth({ estado: 'ausente', sitios: [{ sitio: 'V', sondaje: 0 }] }),
    ],
    ['implante con movilidad', tooth({ estado: 'implante', movilidad: 0 })],
    ['furcación sin anatomía', tooth({ pieza: 11, furca_v: 1 })],
    ['furcación lingual superior', tooth({ pieza: 16, furca_l: 1 })],
    [
      'NIC negativo',
      tooth({ sitios: [{ sitio: 'V', sondaje: 1, recesion: -2 }] }),
    ],
  ])('rechaza: %s', (_name, value) => {
    expect(() => normalizeTeeth([value])).toThrow();
  });
});
