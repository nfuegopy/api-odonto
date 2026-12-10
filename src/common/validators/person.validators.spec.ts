import { ValidationPipe } from '@nestjs/common';
import {
  isRealCalendarDate,
  isValidBirthDateParaguay,
  isValidPersonName,
  todayParaguay,
} from './person.validators';
import {
  CreatePatientDto,
  CreateProfessionalDto,
  PersonaDataDto,
  UpdatePatientDto,
  UpdateProfessionalDto,
} from '../../clinica/dto/clinica.dto';
import { CreateInvitationDto } from '../../organizacion/dto/clinic-invitation.dto';
import { RegisterDto } from '../../auth/dto/register.dto';
import { CreatePersonaDto } from '../../gestion/personas/dto/create-persona.dto';
import { UpdatePersonaDto } from '../../gestion/personas/dto/update-persona.dto';

describe('person.validators — nombres de persona y fechas en Paraguay', () => {
  describe('isValidPersonName', () => {
    it.each([
      'José Antonio',
      'María José',
      'Ana-María',
      "O'Connor",
      'O’Connor',
      'Ñandutí',
      'A',
      'Jose\u0301',
      '  María José  ',
    ])('acepta nombre válido: %p', (nombre) => {
      expect(isValidPersonName(nombre)).toBe(true);
    });

    it.each([
      'Juan123',
      'Pedro!!!',
      'Ana@',
      '12345',
      '',
      '   ',
      '-Ana',
      'Ana-',
      "'Ana",
      "Ana'",
      'Ana_Maria',
      'a'.repeat(101),
      null,
      undefined,
      12345,
    ])('rechaza nombre inválido: %p', (nombre) => {
      expect(isValidPersonName(nombre)).toBe(false);
    });
  });

  describe('isRealCalendarDate y años bisiestos', () => {
    it.each([
      '2024-02-29',
      '2000-02-29',
      '1900-01-01',
      '1890-05-12',
      '2026-12-10',
    ])('acepta fecha real de calendario: %s', (fecha) => {
      expect(isRealCalendarDate(fecha)).toBe(true);
    });

    it.each([
      '2025-02-29',
      '1900-02-29',
      '2025-02-30',
      '2025-04-31',
      '2025-13-01',
      '2025-00-10',
      '2025-01-00',
      '2025/01/01',
      '10-12-2025',
      '2025-1-1',
      '',
      null,
      12345,
    ])('rechaza fecha imposible o mal formada: %p', (fecha) => {
      expect(isRealCalendarDate(fecha)).toBe(false);
    });
  });

  describe('todayParaguay y cambios de día en America/Asuncion (UTC-3)', () => {
    it('entre las 21:00 y las 24:00 de Paraguay (cuando UTC ya es mañana) sigue siendo hoy en Paraguay', () => {
      // 2026-12-10 22:30:00 Paraguay (UTC-3) == 2026-12-11 01:30:00 UTC
      const nocheParaguay = new Date('2026-12-11T01:30:00.000Z');
      expect(todayParaguay(nocheParaguay)).toBe('2026-12-10');
      expect(isValidBirthDateParaguay('2026-12-10', nocheParaguay)).toBe(true);
      expect(isValidBirthDateParaguay('2026-12-09', nocheParaguay)).toBe(true);
      expect(isValidBirthDateParaguay('2026-12-11', nocheParaguay)).toBe(false);
    });

    it('en invierno (julio, 00:30 Paraguay) usa UTC-3 permanente y no DST obsoleto (UTC-4)', () => {
      // 2026-07-15 00:30:00 Paraguay (UTC-3) == 2026-07-15 03:30:00 UTC
      const madrugadaInvierno = new Date('2026-07-15T03:30:00.000Z');
      expect(todayParaguay(madrugadaInvierno)).toBe('2026-07-15');
      expect(isValidBirthDateParaguay('2026-07-15', madrugadaInvierno)).toBe(
        true,
      );
      expect(isValidBirthDateParaguay('2026-07-16', madrugadaInvierno)).toBe(
        false,
      );
    });

    it('no impone un límite arbitrario de edad máxima', () => {
      const now = new Date('2026-12-10T15:00:00.000Z');
      expect(isValidBirthDateParaguay('1895-03-15', now)).toBe(true);
    });
  });

  describe('DTOs centralizados con ValidationPipe', () => {
    const pipe = new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    });
    const validateBody = <T>(metatype: new () => T, payload: object) =>
      pipe.transform(payload, { type: 'body', metatype });

    it('PersonaDataDto acepta nombres Unicode válidos y rechaza dígitos/símbolos/espacios', async () => {
      const ok: unknown = await validateBody(PersonaDataDto, {
        nombre: '  María José  ',
        apellido: "O'Connor",
        fecha_nacimiento: '1990-02-28',
      });
      expect(ok).toMatchObject({
        nombre: 'María José',
        apellido: "O'Connor",
        fecha_nacimiento: '1990-02-28',
      });

      for (const bad of ['Juan123', 'Pedro!!!', 'Ana@', '12345', '   ']) {
        await expect(
          validateBody(PersonaDataDto, { nombre: bad, apellido: 'López' }),
        ).rejects.toBeDefined();
        await expect(
          validateBody(PersonaDataDto, { nombre: 'Ana', apellido: bad }),
        ).rejects.toBeDefined();
      }
    });

    it('CreatePatientDto, UpdatePatientDto, CreateProfessionalDto y UpdateProfessionalDto aplican PersonaDataDto', async () => {
      for (const Dto of [
        CreatePatientDto,
        UpdatePatientDto,
        CreateProfessionalDto,
        UpdateProfessionalDto,
      ]) {
        const extra =
          Dto === CreateProfessionalDto
            ? { especialidad: 'odontologia_general' }
            : {};
        await expect(
          validateBody(Dto, {
            ...extra,
            persona: { nombre: 'Juan123', apellido: 'Pérez' },
          }),
        ).rejects.toBeDefined();
      }
    });

    it('CreateInvitationDto, RegisterDto, CreatePersonaDto y UpdatePersonaDto validan nombres de persona', async () => {
      await expect(
        validateBody(CreateInvitationDto, {
          email: 'inv@example.test',
          nombre: 'Ñandutí',
          apellido: 'Ana-María',
          role_codes: ['dentist'],
        }),
      ).resolves.toMatchObject({ nombre: 'Ñandutí', apellido: 'Ana-María' });

      await expect(
        validateBody(CreateInvitationDto, {
          email: 'inv@example.test',
          nombre: 'Pedro!!!',
          role_codes: ['dentist'],
        }),
      ).rejects.toBeDefined();

      await expect(
        validateBody(RegisterDto, {
          email: 'reg@example.test',
          password: 'Password123!',
          password_confirmation: 'Password123!',
          nombre: 'Ana@',
          apellido: 'López',
        }),
      ).rejects.toBeDefined();

      await expect(
        validateBody(CreatePersonaDto, {
          nombre: '12345',
          apellido: 'López',
          documentos: [{ tipo_documento_id: 1, numero: '123456' }],
        }),
      ).rejects.toBeDefined();

      await expect(
        validateBody(UpdatePersonaDto, {
          nombre: '   ',
        }),
      ).rejects.toBeDefined();
    });
  });
});
