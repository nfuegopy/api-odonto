import type { ValueTransformer } from 'typeorm';

/**
 * Transformador explícito para columnas `json` compatible con MySQL 8.0.40 y
 * MariaDB 12.3.4 bajo `mysql2`.
 *
 * - MySQL 8.0 devuelve columnas `JSON` ya deserializadas (objetos/arrays).
 * - MariaDB 12.x almacena `JSON` como `LONGTEXT` con `CHECK (json_valid(...))`,
 *   por lo que `mysql2` las devuelve como `string`.
 *
 * Reglas:
 * - No serializa dos veces en `to()` (TypeORM ya aplica `JSON.stringify` para
 *   columnas `type: 'json'`).
 * - No deserializa dos veces en `from()`: si ya es objeto/array/primitivo, lo
 *   devuelve tal cual.
 * - Preserva `null`, `undefined`, arrays y objetos.
 * - Nunca oculta JSON corrupto ni expone valores clínicos en mensajes de error.
 */
export const jsonColumnTransformer: ValueTransformer = {
  to<T>(value: T): T {
    return value;
  },
  from(value: unknown): unknown {
    if (value === null || value === undefined) {
      return value;
    }
    if (typeof value === 'string') {
      try {
        return JSON.parse(value);
      } catch {
        throw new Error('Valor JSON inválido almacenado en base de datos.');
      }
    }
    return value;
  },
};

/**
 * Detecta violaciones de restricciones `CHECK` tanto en MySQL 8.0 como en
 * MariaDB 12.x sin depender del nombre simbólico erróneo que `mysql2` asigna
 * al errno 4025 de MariaDB (`ER_INNODB_AUTOEXTEND_SIZE_OUT_OF_RANGE`).
 *
 * - MySQL 8.0: errno 3819 (`ER_CHECK_CONSTRAINT_VIOLATED`).
 * - MariaDB 10.2+/12.x: errno 4025 con `sqlState === '23000'`.
 */
export function isCheckConstraintViolation(error: unknown): boolean {
  const e = error as {
    errno?: number;
    sqlState?: string;
    driverError?: { errno?: number; sqlState?: string };
  };
  const errno = e?.driverError?.errno ?? e?.errno;
  const sqlState = e?.driverError?.sqlState ?? e?.sqlState;
  if (errno === 3819) {
    return true;
  }
  if (errno === 4025 && (sqlState === '23000' || sqlState === undefined)) {
    return true;
  }
  return false;
}
