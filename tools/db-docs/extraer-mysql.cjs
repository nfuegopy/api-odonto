#!/usr/bin/env node
/**
 * Extrae la ESTRUCTURA (nunca los datos) de una base MySQL local, en solo lectura.
 *
 * - Solo ejecuta SELECT sobre INFORMATION_SCHEMA, SHOW CREATE TABLE y la lista de nombres
 *   de la tabla `migrations` (nombre y timestamp de cada migración; no son datos personales).
 * - La sesión se abre con `SET SESSION TRANSACTION READ ONLY` + `START TRANSACTION READ ONLY`:
 *   MySQL rechaza cualquier escritura aunque el usuario tuviera privilegios.
 * - Solo host loopback y solo las bases de la lista permitida.
 * - La credencial NO se guarda en el repositorio: se lee de un archivo externo
 *   (`--env-file <ruta>`) o de variables de entorno, y nunca se imprime.
 * - Del DDL se elimina `AUTO_INCREMENT=<n>` (revela volumen de filas y cambia en cada alta).
 *
 * Uso (desde sistema-odontologico/api):
 *   node tools/db-docs/extraer-mysql.cjs --env-file ../../.ai-local/secrets/test-migrator.env
 * Variables aceptadas (archivo o entorno): DBDOCS_USER / DBDOCS_PASSWORD, o
 *   TEST_MIG_DB_USER / TEST_MIG_DB_PASSWORD. Opcionales: DBDOCS_HOST (127.0.0.1), DBDOCS_PORT (3306).
 * Salida: docs/database/modelo/datos/esquema-mysql.json
 */
'use strict';
const fs = require('fs');
const path = require('path');

const API = path.resolve(__dirname, '..', '..');
const SALIDA = path.join(API, 'docs', 'database', 'modelo', 'datos', 'esquema-mysql.json');
const BASES_PERMITIDAS = ['odontologia_api_test'];
const HOSTS_LOOPBACK = ['127.0.0.1', 'localhost', '::1'];

function argumento(nombre) {
  const i = process.argv.indexOf(nombre);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function leerEnvFile(ruta) {
  const valores = {};
  for (const linea of fs.readFileSync(ruta, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(linea);
    if (m) valores[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return valores;
}

function configuracion() {
  const archivo = argumento('--env-file');
  const v = { ...(archivo ? leerEnvFile(path.resolve(archivo)) : {}), ...process.env };
  const cfg = {
    host: v.DBDOCS_HOST || '127.0.0.1',
    port: Number(v.DBDOCS_PORT || 3306),
    user: v.DBDOCS_USER || v.TEST_MIG_DB_USER,
    password: v.DBDOCS_PASSWORD || v.TEST_MIG_DB_PASSWORD,
    database: argumento('--database') || 'odontologia_api_test',
  };
  if (!HOSTS_LOOPBACK.includes(cfg.host)) throw new Error('Solo se permite un host loopback.');
  if (!BASES_PERMITIDAS.includes(cfg.database))
    throw new Error(`Base no permitida. Permitidas: ${BASES_PERMITIDAS.join(', ')}.`);
  if (!cfg.user || !cfg.password) throw new Error('Faltan usuario o contraseña (ver encabezado).');
  return cfg;
}

function sinSecretos(mensaje, cfg) {
  return String(mensaje).split(cfg.password).join('[oculto]');
}

const SQL_SOLO_LECTURA = /^\s*(SELECT|SHOW CREATE TABLE|SET SESSION TRANSACTION READ ONLY|START TRANSACTION READ ONLY|ROLLBACK)\b/i;

async function main() {
  const cfg = configuracion();
  const mysql = require(path.join(API, 'node_modules', 'mysql2', 'promise'));
  const conn = await mysql.createConnection({ ...cfg, multipleStatements: false, dateStrings: true });
  const q = async (sql, params = []) => {
    if (!SQL_SOLO_LECTURA.test(sql)) throw new Error(`Sentencia no permitida: ${sql.slice(0, 40)}`);
    const [rows] = await conn.query(sql, params);
    return rows;
  };
  try {
    await q('SET SESSION TRANSACTION READ ONLY');
    await q('START TRANSACTION READ ONLY');
    const [{ db, version }] = await q('SELECT DATABASE() AS db, VERSION() AS version');
    if (db !== cfg.database) throw new Error('DATABASE() no coincide con la base pedida.');
    const S = [cfg.database];

    const tablas = await q(
      `SELECT TABLE_NAME AS nombre, TABLE_TYPE AS tipo, ENGINE AS engine, TABLE_COLLATION AS collation,
              TABLE_COMMENT AS comentario
         FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = ? ORDER BY TABLE_NAME`, S);
    const columnas = await q(
      `SELECT TABLE_NAME AS tabla, COLUMN_NAME AS nombre, ORDINAL_POSITION AS posicion,
              COLUMN_TYPE AS tipo, DATA_TYPE AS tipoBase, IS_NULLABLE AS nullable,
              COLUMN_DEFAULT AS valorDefecto, EXTRA AS extra, COLUMN_KEY AS clave,
              CHARACTER_SET_NAME AS charset, COLLATION_NAME AS collation, COLUMN_COMMENT AS comentario,
              GENERATION_EXPRESSION AS generacion
         FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = ? ORDER BY TABLE_NAME, ORDINAL_POSITION`, S);
    const indices = await q(
      `SELECT TABLE_NAME AS tabla, INDEX_NAME AS nombre, NON_UNIQUE AS noUnico, SEQ_IN_INDEX AS orden,
              COLUMN_NAME AS columna, INDEX_TYPE AS tipo, EXPRESSION AS expresion
         FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = ?
        ORDER BY TABLE_NAME, INDEX_NAME, SEQ_IN_INDEX`, S);
    const fks = await q(
      `SELECT k.TABLE_NAME AS tabla, k.CONSTRAINT_NAME AS nombre, k.COLUMN_NAME AS columna,
              k.ORDINAL_POSITION AS orden, k.REFERENCED_TABLE_NAME AS tablaRef,
              k.REFERENCED_COLUMN_NAME AS columnaRef, r.UPDATE_RULE AS onUpdate, r.DELETE_RULE AS onDelete
         FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE k
         JOIN INFORMATION_SCHEMA.REFERENTIAL_CONSTRAINTS r
           ON r.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA AND r.CONSTRAINT_NAME = k.CONSTRAINT_NAME
          AND r.TABLE_NAME = k.TABLE_NAME
        WHERE k.TABLE_SCHEMA = ? AND k.REFERENCED_TABLE_NAME IS NOT NULL
        ORDER BY k.TABLE_NAME, k.CONSTRAINT_NAME, k.ORDINAL_POSITION`, S);
    const checks = await q(
      `SELECT t.TABLE_NAME AS tabla, c.CONSTRAINT_NAME AS nombre, c.CHECK_CLAUSE AS expresion
         FROM INFORMATION_SCHEMA.CHECK_CONSTRAINTS c
         JOIN INFORMATION_SCHEMA.TABLE_CONSTRAINTS t
           ON t.CONSTRAINT_SCHEMA = c.CONSTRAINT_SCHEMA AND t.CONSTRAINT_NAME = c.CONSTRAINT_NAME
          AND t.CONSTRAINT_TYPE = 'CHECK'
        WHERE c.CONSTRAINT_SCHEMA = ? ORDER BY t.TABLE_NAME, c.CONSTRAINT_NAME`, S);
    const triggers = await q(
      `SELECT EVENT_OBJECT_TABLE AS tabla, TRIGGER_NAME AS nombre, ACTION_TIMING AS momento,
              EVENT_MANIPULATION AS evento
         FROM INFORMATION_SCHEMA.TRIGGERS WHERE TRIGGER_SCHEMA = ?`, S);
    const vistas = await q(
      'SELECT TABLE_NAME AS nombre FROM INFORMATION_SCHEMA.VIEWS WHERE TABLE_SCHEMA = ?', S);

    const ddl = {};
    for (const t of tablas.filter((x) => x.tipo === 'BASE TABLE')) {
      const [fila] = await q(`SHOW CREATE TABLE \`${t.nombre.replace(/`/g, '')}\``);
      ddl[t.nombre] = fila['Create Table'].replace(/ AUTO_INCREMENT=\d+/, '');
    }

    let migracionesAplicadas = [];
    if (tablas.some((t) => t.nombre === 'migrations')) {
      migracionesAplicadas = await q('SELECT timestamp, name FROM `migrations` ORDER BY timestamp');
    }
    await q('ROLLBACK');

    const resultado = {
      origen: {
        base: cfg.database,
        servidor: `MySQL ${version}`,
        extraidoEn: new Date().toISOString(),
        metodo: 'INFORMATION_SCHEMA + SHOW CREATE TABLE en transacción READ ONLY; sin filas de datos',
      },
      tablas, columnas, indices, fks, checks, triggers, vistas, ddl, migracionesAplicadas,
    };
    fs.mkdirSync(path.dirname(SALIDA), { recursive: true });
    fs.writeFileSync(SALIDA, JSON.stringify(resultado, null, 2) + '\n');
    console.log(
      `OK ${cfg.database}: ${tablas.length} tablas, ${columnas.length} columnas, ` +
        `${new Set(fks.map((f) => f.tabla + '.' + f.nombre)).size} FKs, ${checks.length} CHECKs, ` +
        `${new Set(indices.map((i) => i.tabla + '.' + i.nombre)).size} índices, ${triggers.length} triggers, ` +
        `${vistas.length} vistas, ${migracionesAplicadas.length} migraciones registradas -> ${path.relative(API, SALIDA)}`,
    );
  } catch (e) {
    console.error('ERROR:', sinSecretos(e && e.message, cfg));
    process.exitCode = 1;
  } finally {
    await conn.end();
  }
}

main().catch((e) => {
  console.error('ERROR:', e && e.message ? e.message.replace(/password[^,]*/gi, '[oculto]') : e);
  process.exitCode = 1;
});
