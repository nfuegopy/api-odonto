import { registerDecorator, type ValidationOptions } from 'class-validator';

/**
 * Nombre o apellido de una PERSONA: letras Unicode (incluye tildes, ñ, ü),
 * marcas combinantes, espacios internos, apóstrofes (' ’) y guiones (-).
 * Debe empezar y terminar en letra (o marca combinante al final).
 * No usar para razones sociales, nombres de clínicas, direcciones ni texto libre.
 */
export const PERSON_NAME_REGEX = /^\p{L}(?:[\p{L}\p{M}\s'’-]*[\p{L}\p{M}])?$/u;

export const PERSON_NAME_MESSAGE =
  'Solo se permiten letras, espacios, apóstrofes y guiones.';

const PARAGUAY_OFFSET_MS = 3 * 60 * 60 * 1000;

export function isValidPersonName(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (trimmed === '' || trimmed.length > 100) return false;
  return PERSON_NAME_REGEX.test(trimmed);
}

/**
 * Fecha "de hoy" en Paraguay (America/Asuncion, UTC-3 permanente desde 2024).
 * Se calcula con desplazamiento fijo UTC-3 para evitar reglas DST obsoletas
 * en ICU/Node y desfasajes de cambio de día respecto a UTC.
 */
export function todayParaguay(now: Date = new Date()): string {
  return new Date(now.getTime() - PARAGUAY_OFFSET_MS)
    .toISOString()
    .slice(0, 10);
}

/** Verifica formato AAAA-MM-DD y fecha real de calendario (incluye años bisiestos). */
export function isRealCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1) return false;
  const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const daysInMonth = [
    31,
    isLeap ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ];
  return day <= daysInMonth[month - 1];
}

export function isValidBirthDateParaguay(
  value: unknown,
  now: Date = new Date(),
): boolean {
  if (!isRealCalendarDate(value)) return false;
  return value <= todayParaguay(now);
}

export function IsPersonName(options?: ValidationOptions): PropertyDecorator {
  return (object, propertyName) =>
    registerDecorator({
      name: 'isPersonName',
      target: object.constructor,
      propertyName: propertyName as string,
      options: { message: PERSON_NAME_MESSAGE, ...options },
      validator: {
        validate(value: unknown) {
          return isValidPersonName(value);
        },
      },
    });
}

export function IsBirthDateParaguay(
  options?: ValidationOptions,
): PropertyDecorator {
  return (object, propertyName) =>
    registerDecorator({
      name: 'isBirthDateParaguay',
      target: object.constructor,
      propertyName: propertyName as string,
      options: {
        message:
          'fecha_nacimiento debe ser una fecha real (AAAA-MM-DD) y no posterior a hoy en Paraguay.',
        ...options,
      },
      validator: {
        validate(value: unknown) {
          return isValidBirthDateParaguay(value);
        },
      },
    });
}
