import * as mysql2 from 'mysql2';
import { SET_UTC_SESSION_SQL } from './data-source';

/**
 * F1 — UTC por conexión (política OD_006_DECISIONES_C1 "UTC y expiración").
 *
 * `timezone: 'Z'` solo controla cómo mysql2 serializa/parsea Date; NO cambia la
 * zona de la sesión MySQL. Este envoltorio del módulo mysql2 se entrega a TypeORM
 * como `driver` y registra, ANTES de que exista cualquier conexión, un listener
 * del evento 'connection' del pool: cada conexión física nueva ejecuta
 * `SET SESSION time_zone = '+00:00'` como primer comando.
 *
 * Orden garantizado por mysql2 (lib/base/pool.js): el pool emite 'connection'
 * al terminar el handshake y antes de entregar la conexión al solicitante, y los
 * comandos de una conexión se ejecutan en serie, de modo que el SET precede a
 * cualquier consulta de negocio. Las conexiones reutilizadas conservan la sesión
 * (mysql2 no resetea variables de sesión al liberar/readquirir).
 *
 * Fail-closed: si el SET falla, la conexión se destruye; los comandos encolados
 * en ella fallan y el pool crea otra conexión en el próximo uso.
 */

export interface UtcSessionConnectionLike {
  query(sql: string, callback: (error: unknown) => void): unknown;
  destroy(): void;
}

export interface UtcSessionPoolLike {
  on(
    event: 'connection',
    listener: (connection: UtcSessionConnectionLike) => void,
  ): unknown;
}

export interface MysqlDriverModuleLike {
  createPool(config: unknown): UtcSessionPoolLike;
  [key: string]: unknown;
}

export function attachUtcSessionToPool<T extends UtcSessionPoolLike>(
  pool: T,
): T {
  pool.on('connection', (connection) => {
    connection.query(SET_UTC_SESSION_SQL, (error) => {
      if (error) {
        connection.destroy();
      }
    });
  });
  return pool;
}

export function createUtcMysqlDriver(
  base: MysqlDriverModuleLike = mysql2 as unknown as MysqlDriverModuleLike,
): MysqlDriverModuleLike {
  return {
    ...base,
    createPool(config: unknown) {
      return attachUtcSessionToPool(base.createPool(config));
    },
  };
}
