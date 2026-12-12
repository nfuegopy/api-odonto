'use strict';
/**
 * Parser mínimo del DDL de MySQL que usa este proyecto. Convierte al MISMO modelo tanto
 * las sentencias de las migraciones (CREATE TABLE, ALTER TABLE, DROP/RENAME TABLE,
 * CREATE INDEX) como la salida real de SHOW CREATE TABLE, para poder compararlas.
 *
 * Modelo de tabla:
 *   { nombre, columnas: {nombre: {tipo, nullable, defecto, autoIncremento, onUpdate,
 *     charset, collation, orden}}, pk: [col], indices: {nombre: {unico, columnas}},
 *     fks: {nombre: {columnas, tablaRef, columnasRef, onDelete, onUpdate}},
 *     checks: {nombre: expresion}, opciones: {engine, charset, collate}, origen: {...} }
 *
 * `origen` (solo en migraciones) registra qué migración creó o modificó cada elemento.
 */

function separarNivelSuperior(texto, separador = ',') {
  const partes = [];
  let nivel = 0, comilla = null, actual = '';
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (comilla) {
      actual += c;
      if (c === comilla && texto[i - 1] !== '\\') comilla = null;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') { comilla = c; actual += c; continue; }
    if (c === '(') nivel++;
    if (c === ')') nivel--;
    if (c === separador && nivel === 0) { partes.push(actual.trim()); actual = ''; continue; }
    actual += c;
  }
  if (actual.trim()) partes.push(actual.trim());
  return partes;
}

/** Devuelve el contenido entre el primer '(' desde `desde` y su ')' de cierre. */
function parentesis(texto, desde = 0) {
  const ini = texto.indexOf('(', desde);
  if (ini < 0) return null;
  let nivel = 0, comilla = null;
  for (let i = ini; i < texto.length; i++) {
    const c = texto[i];
    if (comilla) { if (c === comilla && texto[i - 1] !== '\\') comilla = null; continue; }
    if (c === "'" || c === '"' || c === '`') { comilla = c; continue; }
    if (c === '(') nivel++;
    if (c === ')' && --nivel === 0) return { interior: texto.slice(ini + 1, i), fin: i + 1, ini };
  }
  return null;
}

const id = (s) => s.replace(/`/g, '').trim();
const listaIds = (s) =>
  separarNivelSuperior(s).map((x) => id(x.replace(/\(\d+\)\s*$/, '').replace(/\s+(ASC|DESC)$/i, '')));

const ENTEROS = ['tinyint', 'smallint', 'mediumint', 'int', 'bigint'];

function normalizarTipo(tipo) {
  let t = tipo.trim().toLowerCase().replace(/\s+/g, ' ').replace(/\s*,\s*/g, ',').replace(/\(\s*/g, '(').replace(/\s*\)/g, ')');
  t = t.replace(/^integer\b/, 'int').replace(/^(bool|boolean)\b/, 'tinyint(1)');
  const m = /^(\w+)(\((\d+)\))?(.*)$/.exec(t);
  if (m && ENTEROS.includes(m[1]) && !(m[1] === 'tinyint' && m[3] === '1')) t = m[1] + m[4];
  return t.replace(/\s+/g, ' ').trim();
}

function normalizarDefecto(v) {
  if (v === undefined || v === null) return v;
  let s = String(v).trim();
  if (/^null$/i.test(s)) return null;
  if (/^'.*'$/s.test(s)) s = s.slice(1, -1).replace(/''/g, "'");
  if (/^current_timestamp(\(\d*\))?$/i.test(s) || /^now\(\)$/i.test(s)) return s.toUpperCase().replace('NOW()', 'CURRENT_TIMESTAMP');
  if (/^\(.*\)$/s.test(s)) return s.replace(/\s+/g, ' ');
  return s;
}

const PALABRAS_FIN_TIPO = /\s+(NOT\s+NULL|NULL|DEFAULT|AUTO_INCREMENT|ON\s+UPDATE|CHARACTER\s+SET|CHARSET|COLLATE|COMMENT|GENERATED|AS\s*\(|AFTER|FIRST|PRIMARY\s+KEY|UNIQUE|CHECK|INVISIBLE|VISIBLE|SRID)\b/i;

function parsearColumna(def) {
  const m = /^`?([\w$]+)`?\s+([\s\S]*)$/.exec(def.trim());
  if (!m) return null;
  const nombre = m[1];
  let resto = m[2];
  // Tipo: hasta la primera palabra clave de atributo (respetando paréntesis del tipo).
  let tipo;
  const p = /^\w+\s*\(/.test(resto) ? parentesis(resto) : null;
  if (p) {
    const despues = resto.slice(p.fin);
    const sufijo = /^((?:\s+(?:unsigned|zerofill|signed))*)/i.exec(despues)[1];
    tipo = resto.slice(0, p.fin) + sufijo;
    resto = despues.slice(sufijo.length);
  } else {
    const corte = resto.search(PALABRAS_FIN_TIPO);
    tipo = corte < 0 ? resto : resto.slice(0, corte);
    resto = corte < 0 ? '' : resto.slice(corte);
  }
  const col = { nombre, tipo: normalizarTipo(tipo), nullable: true, defecto: undefined, autoIncremento: false, onUpdate: null, charset: null, collation: null };
  const charset = /(?:CHARACTER\s+SET|CHARSET)\s+(\w+)/i.exec(resto);
  if (charset) col.charset = charset[1].toLowerCase();
  const coll = /COLLATE\s+(\w+)/i.exec(resto);
  if (coll) col.collation = coll[1].toLowerCase();
  if (/\bNOT\s+NULL\b/i.test(resto)) col.nullable = false;
  if (/\bAUTO_INCREMENT\b/i.test(resto)) col.autoIncremento = true;
  const onUpd = /ON\s+UPDATE\s+(CURRENT_TIMESTAMP(?:\(\d*\))?)/i.exec(resto);
  if (onUpd) col.onUpdate = onUpd[1].toUpperCase();
  const dflt = /\bDEFAULT\s+('(?:[^']|'')*'|\((?:[^()]|\([^()]*\))*\)|CURRENT_TIMESTAMP(?:\(\d*\))?|[\w.+-]+)/i.exec(resto);
  if (dflt) col.defecto = normalizarDefecto(dflt[1]);
  if (/\bPRIMARY\s+KEY\b/i.test(resto)) col.pkEnLinea = true;
  return col;
}

function tablaVacia(nombre) {
  return { nombre, columnas: {}, ordenColumnas: [], pk: [], indices: {}, fks: {}, checks: {}, opciones: {}, origen: { tabla: null, columnas: {}, indices: {}, fks: {}, checks: {}, modificaciones: [] } };
}

function agregarDefinicion(t, def, origen) {
  const d = def.trim();
  let m;
  if ((m = /^PRIMARY\s+KEY\s*(?:`\w+`\s*)?\(([\s\S]*)\)/i.exec(d))) {
    t.pk = listaIds(parentesis(d).interior);
    return;
  }
  if ((m = /^(?:CONSTRAINT\s+`?(\w+)`?\s+)?UNIQUE(?:\s+(?:KEY|INDEX))?\s*(?:`?(\w+)`?\s*)?\(/i.exec(d))) {
    const nombre = m[2] || m[1] || `__unique_${Object.keys(t.indices).length}`;
    t.indices[nombre] = { unico: true, columnas: listaIds(parentesis(d).interior) };
    t.origen.indices[nombre] = origen;
    return;
  }
  if ((m = /^(?:KEY|INDEX)\s+`?(\w+)`?\s*\(/i.exec(d))) {
    t.indices[m[1]] = { unico: false, columnas: listaIds(parentesis(d).interior) };
    t.origen.indices[m[1]] = origen;
    return;
  }
  if ((m = /^(?:CONSTRAINT\s+`?(\w+)`?\s+)?FOREIGN\s+KEY\s*(?:`?(\w+)`?\s*)?\(/i.exec(d))) {
    const p1 = parentesis(d);
    const ref = /REFERENCES\s+`?(\w+)`?\s*\(/i.exec(d.slice(p1.fin));
    const p2 = parentesis(d, p1.fin + ref.index);
    const onDelete = /ON\s+DELETE\s+(RESTRICT|CASCADE|SET\s+NULL|NO\s+ACTION|SET\s+DEFAULT)/i.exec(d);
    const onUpdate = /ON\s+UPDATE\s+(RESTRICT|CASCADE|SET\s+NULL|NO\s+ACTION|SET\s+DEFAULT)/i.exec(d);
    const nombre = m[1] || m[2] || `__fk_${Object.keys(t.fks).length}`;
    t.fks[nombre] = {
      columnas: listaIds(p1.interior), tablaRef: ref[1], columnasRef: listaIds(p2.interior),
      // MySQL muestra NO ACTION/RESTRICT omitidos; ambos se comportan igual en InnoDB.
      onDelete: onDelete ? onDelete[1].toUpperCase().replace(/\s+/, ' ') : 'RESTRICT',
      onUpdate: onUpdate ? onUpdate[1].toUpperCase().replace(/\s+/, ' ') : 'RESTRICT',
    };
    t.origen.fks[nombre] = origen;
    return;
  }
  if ((m = /^(?:CONSTRAINT\s+`?(\w+)`?\s+)?CHECK\s*\(/i.exec(d))) {
    const nombre = m[1] || `__check_${Object.keys(t.checks).length}`;
    t.checks[nombre] = parentesis(d).interior.trim();
    t.origen.checks[nombre] = origen;
    return;
  }
  if (/^(FULLTEXT|SPATIAL)\b/i.test(d)) return;
  const col = parsearColumna(d);
  if (col) {
    if (col.pkEnLinea) { t.pk = [col.nombre]; delete col.pkEnLinea; }
    t.columnas[col.nombre] = col;
    if (!t.ordenColumnas.includes(col.nombre)) t.ordenColumnas.push(col.nombre);
    t.origen.columnas[col.nombre] = origen;
  }
}

function parsearCreateTable(sql, origen) {
  const m = /^\s*CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?`?(\w+)`?\s*/i.exec(sql);
  const t = tablaVacia(m[1]);
  t.origen.tabla = origen;
  const p = parentesis(sql, m[0].length - 1);
  for (const def of separarNivelSuperior(p.interior)) agregarDefinicion(t, def, origen);
  const opciones = sql.slice(p.fin);
  const engine = /ENGINE\s*=\s*(\w+)/i.exec(opciones);
  const charset = /(?:DEFAULT\s+)?(?:CHARSET|CHARACTER\s+SET)\s*=\s*(\w+)/i.exec(opciones);
  const collate = /COLLATE\s*=\s*(\w+)/i.exec(opciones);
  t.opciones = { engine: engine && engine[1], charset: charset && charset[1].toLowerCase(), collate: collate && collate[1].toLowerCase() };
  return t;
}

function aplicarAlter(t, clausulas, origen) {
  for (const c of separarNivelSuperior(clausulas)) {
    let m;
    t.origen.modificaciones.push({ origen, clausula: c.replace(/\s+/g, ' ') });
    if ((m = /^ADD\s+COLUMN\s+([\s\S]+)$/i.exec(c)) || (m = /^ADD\s+(`\w+`[\s\S]+)$/i.exec(c))) {
      agregarDefinicion(t, m[1].replace(/\s+(AFTER\s+`?\w+`?|FIRST)\s*$/i, ''), origen);
    } else if ((m = /^MODIFY(?:\s+COLUMN)?\s+([\s\S]+)$/i.exec(c))) {
      const col = parsearColumna(m[1].replace(/\s+(AFTER\s+`?\w+`?|FIRST)\s*$/i, ''));
      t.columnas[col.nombre] = col;
      t.origen.columnas[col.nombre] = origen;
    } else if ((m = /^CHANGE(?:\s+COLUMN)?\s+`?(\w+)`?\s+([\s\S]+)$/i.exec(c))) {
      const col = parsearColumna(m[2]);
      delete t.columnas[m[1]];
      t.ordenColumnas = t.ordenColumnas.map((x) => (x === m[1] ? col.nombre : x));
      t.columnas[col.nombre] = col;
      t.origen.columnas[col.nombre] = origen;
    } else if ((m = /^ALTER(?:\s+COLUMN)?\s+`?(\w+)`?\s+SET\s+DEFAULT\s+([\s\S]+)$/i.exec(c))) {
      t.columnas[m[1]].defecto = normalizarDefecto(m[2]);
      t.origen.columnas[m[1]] = origen;
    } else if ((m = /^ALTER(?:\s+COLUMN)?\s+`?(\w+)`?\s+DROP\s+DEFAULT$/i.exec(c))) {
      t.columnas[m[1]].defecto = undefined;
    } else if ((m = /^ADD\s+([\s\S]+)$/i.exec(c))) {
      agregarDefinicion(t, m[1], origen);
    } else if ((m = /^DROP\s+(?:CHECK|CONSTRAINT)\s+`?(\w+)`?$/i.exec(c))) {
      delete t.checks[m[1]]; delete t.fks[m[1]];
    } else if ((m = /^DROP\s+(?:INDEX|KEY)\s+`?(\w+)`?$/i.exec(c))) {
      delete t.indices[m[1]];
    } else if ((m = /^DROP\s+FOREIGN\s+KEY\s+`?(\w+)`?$/i.exec(c))) {
      delete t.fks[m[1]];
    } else if (/^DROP\s+PRIMARY\s+KEY$/i.test(c)) {
      t.pk = [];
    } else if ((m = /^DROP(?:\s+COLUMN)?\s+`?(\w+)`?$/i.exec(c))) {
      delete t.columnas[m[1]];
      t.ordenColumnas = t.ordenColumnas.filter((x) => x !== m[1]);
    } else if ((m = /^RENAME\s+(?:INDEX|KEY)\s+`?(\w+)`?\s+TO\s+`?(\w+)`?$/i.exec(c))) {
      t.indices[m[2]] = t.indices[m[1]]; delete t.indices[m[1]];
    } else if ((m = /^RENAME\s+COLUMN\s+`?(\w+)`?\s+TO\s+`?(\w+)`?$/i.exec(c))) {
      t.columnas[m[2]] = { ...t.columnas[m[1]], nombre: m[2] }; delete t.columnas[m[1]];
      t.ordenColumnas = t.ordenColumnas.map((x) => (x === m[1] ? m[2] : x));
    } else {
      throw new Error(`Cláusula ALTER no soportada: ${c.slice(0, 80)}`);
    }
  }
}

/** Reproduce las migraciones en orden y devuelve {tablas, noInterpretadas, dml}. */
function esquemaDesdeMigraciones(migraciones) {
  const tablas = {};
  const noInterpretadas = [];
  let dml = 0;
  for (const mig of migraciones) {
    const origen = mig.clase;
    for (const sql of mig.sentencias) {
      let m;
      if (/^\s*CREATE\s+TABLE/i.test(sql)) {
        const t = parsearCreateTable(sql, origen);
        tablas[t.nombre] = t;
      } else if ((m = /^\s*ALTER\s+TABLE\s+`?(\w+)`?\s+([\s\S]+)$/i.exec(sql))) {
        aplicarAlter(tablas[m[1]], m[2], origen);
      } else if ((m = /^\s*DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?`?(\w+)`?/i.exec(sql))) {
        delete tablas[m[1]];
      } else if ((m = /^\s*RENAME\s+TABLE\s+`?(\w+)`?\s+TO\s+`?(\w+)`?/i.exec(sql))) {
        tablas[m[2]] = { ...tablas[m[1]], nombre: m[2] }; delete tablas[m[1]];
      } else if ((m = /^\s*CREATE\s+(UNIQUE\s+)?INDEX\s+`?(\w+)`?\s+ON\s+`?(\w+)`?\s*\(/i.exec(sql))) {
        tablas[m[3]].indices[m[2]] = { unico: !!m[1], columnas: listaIds(parentesis(sql).interior) };
        tablas[m[3]].origen.indices[m[2]] = origen;
      } else if (/^\s*(INSERT|UPDATE|DELETE|REPLACE)\b/i.test(sql)) {
        dml++;
      } else {
        noInterpretadas.push({ migracion: origen, sql: sql.slice(0, 200) });
      }
    }
  }
  return { tablas, noInterpretadas, dml };
}

module.exports = { parsearCreateTable, esquemaDesdeMigraciones, normalizarTipo, normalizarDefecto, separarNivelSuperior };
