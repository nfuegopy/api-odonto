/**
 * Aislamiento de las transacciones clínicas que leen, bloquean una fila y vuelven a leer.
 *
 * Con REPEATABLE READ (predeterminado) la primera lectura fija la foto de la transacción:
 * - MySQL sigue leyendo esa foto después de esperar el bloqueo, y dos pedidos simultáneos
 *   registraban dos veces el mismo hallazgo;
 * - MariaDB 11.6+ (innodb_snapshot_isolation) corta con el error 1020.
 * Con READ COMMITTED cada lectura posterior al bloqueo ve lo último confirmado.
 *
 * Para bloquear usar siempre `pessimistic_write`: TypeORM traduce `pessimistic_read` a
 * FOR SHARE, que MariaDB no admite.
 */
export const CLINICAL_ISOLATION = 'READ COMMITTED' as const;
