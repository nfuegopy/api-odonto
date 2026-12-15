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
import { ClinicOdontogramController } from './odontogram.controller';
import { ClinicSchemaMissingInterceptor } from './schema-missing.interceptor';
import {
  AddFindingDto,
  CorrectFindingDto,
  DentitionDto,
} from './dto/odontogram.dto';
import { isPermanent, isPrimary, toothInDentition } from './odontogram.service';

jest.mock('../common/guards/menu-rol.guard', () => ({
  MenuRolGuard: class {},
}));

const perm = (method: string) =>
  Reflect.getMetadata(
    REQUIRED_CLINIC_PERMISSIONS,
    (ClinicOdontogramController.prototype as unknown as Record<string, object>)[
      method
    ],
  ) as string[] | undefined;

describe('V5 odontogram controller', () => {
  it('JwtAuthGuard → ClinicContextGuard y 503 sin tablas', () => {
    expect(
      Reflect.getMetadata(GUARDS_METADATA, ClinicOdontogramController),
    ).toEqual([JwtAuthGuard, ClinicContextGuard, DentistryGuard]);
    expect(
      Reflect.getMetadata(INTERCEPTORS_METADATA, ClinicOdontogramController),
    ).toEqual([ClinicSchemaMissingInterceptor]);
  });

  it('lectura con records.read; escrituras con records.write (dato clínico N5)', () => {
    expect(perm('view')).toEqual([P.recordsRead]);
    for (const m of ['dentition', 'addFinding', 'correct'])
      expect(perm(m)).toEqual([P.recordsWrite]);
    expect(
      Object.getOwnPropertyNames(ClinicOdontogramController.prototype),
    ).toHaveLength(5);
  });
});

describe('V5 odontogram DTOs', () => {
  const pipe = new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  const body = <T>(metatype: new () => T, value: object) =>
    pipe.transform(value, { type: 'body', metatype }) as Promise<T>;
  const rejects = (metatype: new () => unknown, value: object) =>
    expect(body(metatype, value)).rejects.toBeDefined();

  it('no acepta clinic_id, paciente_id ni profesional_id del cliente', async () => {
    await rejects(AddFindingDto, {
      pieza: 36,
      superficie: 'O',
      finding_code: 'caries',
      clinic_id: 2,
    });
    await rejects(AddFindingDto, {
      pieza: 36,
      finding_code: 'corona',
      profesional_id: 2,
    });
  });

  it('hallazgo: pieza numérica, superficie normalizada, código de catálogo', async () => {
    const f = await body(AddFindingDto, {
      pieza: '36',
      superficie: ' o ',
      finding_code: 'caries',
      nota: '  ',
    });
    expect(f).toMatchObject({
      pieza: 36,
      superficie: 'O',
      finding_code: 'caries',
      nota: null,
    });
    await rejects(AddFindingDto, {
      pieza: 36,
      superficie: 'X',
      finding_code: 'caries',
    });
    await rejects(AddFindingDto, { pieza: 99, finding_code: 'caries' });
    await rejects(AddFindingDto, { pieza: 36, finding_code: 'DROP TABLE' });
    await rejects(AddFindingDto, {
      pieza: 36,
      finding_code: 'caries',
      nota: 'x'.repeat(501),
    });
  });

  it('dentición con lista cerrada; corrección exige motivo', async () => {
    await expect(
      body(DentitionDto, { denticion: 'mixta' }),
    ).resolves.toMatchObject({ denticion: 'mixta' });
    await rejects(DentitionDto, { denticion: 'adulta' });
    await rejects(CorrectFindingDto, { motivo: '   ' });
  });
});

describe('FDI', () => {
  it('32 permanentes y 20 temporales; pertenencia a la dentición', () => {
    const all = Array.from({ length: 90 }, (_, i) => i);
    expect(all.filter(isPermanent)).toHaveLength(32);
    expect(all.filter(isPrimary)).toHaveLength(20);
    expect(toothInDentition(55, 'permanente')).toBe(false);
    expect(toothInDentition(55, 'mixta')).toBe(true);
    expect(toothInDentition(36, 'temporal')).toBe(false);
    expect(toothInDentition(36, 'mixta')).toBe(true);
  });
});
