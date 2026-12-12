#!/usr/bin/env node
/**
 * Analiza el CÓDIGO (sin conectarse a ninguna base):
 *  1. Entidades TypeORM: carga cada `*.entity.ts` y construye sus metadatos con un DataSource
 *     que NUNCA se inicializa (`buildMetadatas()` no abre conexión).
 *  2. Migraciones: captura el SQL de `up()` con un QueryRunner simulado y reproduce el
 *     esquema resultante (ver capturar-migraciones.cjs y sql-esquema.cjs).
 *  3. Vínculos: módulos Nest que registran cada entidad (`TypeOrmModule.forFeature`) y
 *     archivos que la usan (servicios, controladores, guards...).
 *
 * Uso (desde sistema-odontologico/api):  node tools/db-docs/analizar-codigo.cjs
 * Salida: docs/database/modelo/datos/esquema-codigo.json
 */
'use strict';
const fs = require('fs');
const path = require('path');

const API = path.resolve(__dirname, '..', '..');
const SRC = path.join(API, 'src');
const SALIDA = path.join(API, 'docs', 'database', 'modelo', 'datos', 'esquema-codigo.json');

require(path.join(API, 'node_modules', 'ts-node')).register({
  project: path.join(API, 'tsconfig.json'),
  transpileOnly: true,
});
require(path.join(API, 'node_modules', 'reflect-metadata'));
const typeorm = require(path.join(API, 'node_modules', 'typeorm'));
const { TableUtils } = require(path.join(API, 'node_modules', 'typeorm', 'schema-builder', 'util', 'TableUtils'));
const { TableColumn } = require(path.join(API, 'node_modules', 'typeorm', 'schema-builder', 'table', 'TableColumn'));
const { capturarMigraciones } = require('./capturar-migraciones.cjs');
const { esquemaDesdeMigraciones, normalizarTipo, normalizarDefecto } = require('./sql-esquema.cjs');

const rel = (p) => path.relative(API, p).split(path.sep).join('/');

function recorrer(dir, filtro, acc = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) recorrer(p, filtro, acc);
    else if (filtro(p)) acc.push(p);
  }
  return acc;
}

async function entidades() {
  const archivos = recorrer(SRC, (p) => p.endsWith('.entity.ts'));
  const claseArchivo = new Map();
  for (const archivo of archivos) {
    const mod = require(archivo);
    for (const v of Object.values(mod)) {
      if (typeof v === 'function' && typeorm.getMetadataArgsStorage().tables.some((t) => t.target === v)) {
        claseArchivo.set(v, rel(archivo));
      }
    }
  }
  const ds = new typeorm.DataSource({ type: 'mysql', database: 'sin_conexion', entities: [...claseArchivo.keys()] });
  await ds.buildMetadatas(); // solo metadatos: no hay initialize() ni conexión
  const driver = ds.driver;
  return ds.entityMetadatas.map((m) => ({
    clase: m.targetName,
    archivo: claseArchivo.get(m.target),
    tabla: m.tableName,
    columnas: m.columns.map((c) => {
      let tipoCompleto;
      try {
        tipoCompleto = normalizarTipo(driver.createFullType(new TableColumn(TableUtils.createTableColumnOptions(c, driver))));
      } catch {
        tipoCompleto = normalizarTipo(String(driver.normalizeType(c)));
      }
      if (c.unsigned && !/unsigned/.test(tipoCompleto)) tipoCompleto += ' unsigned';
      let defecto;
      try { defecto = normalizarDefecto(driver.normalizeDefault(c)); } catch { defecto = undefined; }
      return {
        propiedad: c.propertyName,
        nombre: c.databaseName,
        tipo: tipoCompleto,
        nullable: c.isNullable,
        primaria: c.isPrimary,
        generada: c.isGenerated ? c.generationStrategy || true : false,
        defecto,
        onUpdate: c.onUpdate || null,
        relacion: c.relationMetadata ? c.relationMetadata.propertyName : null,
        esCreateDate: c.isCreateDate, esUpdateDate: c.isUpdateDate, esVersion: c.isVersion,
      };
    }),
    relaciones: m.relations.map((r) => ({
      propiedad: r.propertyName,
      tipo: r.relationType,
      tablaDestino: r.inverseEntityMetadata.tableName,
      claseDestino: r.inverseEntityMetadata.targetName,
      propietaria: r.isOwning,
      joinColumns: r.joinColumns.map((j) => ({ columna: j.databaseName, referencia: j.referencedColumn && j.referencedColumn.databaseName })),
      creaFk: r.createForeignKeyConstraints !== false,
    })),
    fks: m.foreignKeys.map((f) => ({
      nombre: f.name, columnas: f.columnNames, tablaRef: f.referencedTablePath,
      columnasRef: f.referencedColumnNames, onDelete: f.onDelete || 'NO ACTION', onUpdate: f.onUpdate || 'NO ACTION',
    })),
    indices: [
      ...m.indices.map((i) => ({ nombre: i.name, explicito: !!i.givenName, unico: i.isUnique, columnas: i.columns.map((c) => c.databaseName) })),
      ...m.uniques.map((u) => ({ nombre: u.name, explicito: !!u.givenName, unico: true, columnas: u.columns.map((c) => c.databaseName) })),
    ],
    checks: m.checks.map((c) => ({ nombre: c.name, expresion: c.expression })),
  }));
}

/** Módulos que registran cada entidad, alcance desde AppModule y archivos que la usan. */
function vinculos(clases) {
  const archivos = recorrer(SRC, (p) => p.endsWith('.ts') && !p.endsWith('.spec.ts') && !p.includes(`${path.sep}database${path.sep}migrations`));
  // Sin comentarios: un nombre de clase mencionado en un comentario no es un uso.
  const sinComentarios = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
  const textos = new Map(archivos.map((a) => [a, sinComentarios(fs.readFileSync(a, 'utf8'))]));
  const modulos = archivos.filter((a) => a.endsWith('.module.ts'));
  const claseModulo = new Map(); // NombreModule -> archivo
  for (const a of modulos) for (const m of textos.get(a).matchAll(/export\s+class\s+(\w+Module)\b/g)) claseModulo.set(m[1], a);
  // Grafo de imports de módulos: AppModule -> alcanzables.
  const alcanzables = new Set();
  const pila = ['AppModule'];
  while (pila.length) {
    const n = pila.pop();
    if (alcanzables.has(n) || !claseModulo.has(n)) continue;
    alcanzables.add(n);
    const texto = textos.get(claseModulo.get(n));
    const imports = /imports\s*:\s*\[([\s\S]*?)\]\s*,?\s*(controllers|providers|exports|\})/m.exec(texto);
    if (imports) for (const m of imports[1].matchAll(/\b(\w+Module)\b/g)) pila.push(m[1]);
  }
  const resultado = {};
  for (const clase of clases) {
    const patron = new RegExp(`\\b${clase}\\b`);
    const registro = modulos.filter((a) => /forFeature\s*\(/.test(textos.get(a)) && new RegExp(`forFeature\\s*\\(\\s*\\[[^\\]]*\\b${clase}\\b`).test(textos.get(a)));
    const usos = archivos.filter((a) => !a.endsWith('.entity.ts') && !a.endsWith('.module.ts') && patron.test(textos.get(a)));
    const nombresModulo = registro.flatMap((a) => [...textos.get(a).matchAll(/export\s+class\s+(\w+Module)\b/g)].map((m) => m[1]));
    resultado[clase] = {
      modulos: registro.map(rel),
      cargadaEnRuntime: nombresModulo.some((n) => alcanzables.has(n)),
      servicios: usos.filter((a) => a.endsWith('.service.ts')).map(rel),
      // Controladores directos o que inyectan alguno de los servicios que usan la entidad.
      controladores: [...new Set([...usos.filter((a) => a.endsWith('.controller.ts')), ...archivos.filter((a) => a.endsWith('.controller.ts') && usos.filter((u) => u.endsWith('.service.ts')).flatMap((u) => [...textos.get(u).matchAll(/export\s+class\s+(\w+)/g)].map((m) => m[1])).some((c) => new RegExp('\\b' + c + '\\b').test(textos.get(a))))])].map(rel),
      otros: usos.filter((a) => !a.endsWith('.service.ts') && !a.endsWith('.controller.ts')).map(rel),
    };
  }
  return { porClase: resultado, modulosAlcanzables: [...alcanzables].sort() };
}

function registroBaseline() {
  const texto = fs.readFileSync(path.join(SRC, 'database', 'baseline.registry.ts'), 'utf8');
  return [...texto.matchAll(/modulePath:\s*'(src\/database\/migrations\/[^']+)'/g)].map((m) => m[1]);
}

async function main() {
  const ents = await entidades();
  const migraciones = await capturarMigraciones(path.join(SRC, 'database', 'migrations'));
  const errores = migraciones.filter((m) => m.error);
  if (errores.length) throw new Error(`Captura incompleta: ${errores.map((e) => `${e.clase}: ${e.error}`).join('; ')}`);
  const reproducido = esquemaDesdeMigraciones(migraciones);
  const salida = {
    generadoEn: new Date().toISOString(),
    entidades: ents,
    vinculos: vinculos(ents.map((e) => e.clase)),
    migraciones: migraciones.map((m) => ({ archivo: m.archivo, clase: m.clase, timestamp: m.timestamp, sentencias: m.sentencias })),
    esquemaMigraciones: reproducido,
    registroBaseline: registroBaseline(),
  };
  fs.mkdirSync(path.dirname(SALIDA), { recursive: true });
  fs.writeFileSync(SALIDA, JSON.stringify(salida, null, 2) + '\n');
  console.log(
    `OK código: ${ents.length} entidades, ${migraciones.length} migraciones ` +
      `(${migraciones.reduce((n, m) => n + m.sentencias.length, 0)} sentencias, ${reproducido.dml} DML, ` +
      `${reproducido.noInterpretadas.length} sin interpretar) -> ${Object.keys(reproducido.tablas).length} tablas reproducidas -> ${rel(SALIDA)}`,
  );
}

main().catch((e) => {
  console.error('ERROR:', e && e.stack ? e.stack : e);
  process.exitCode = 1;
});
