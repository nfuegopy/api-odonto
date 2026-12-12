#!/usr/bin/env node
/**
 * Genera la documentación navegable del modelo de datos a partir de:
 *   - datos/esquema-mysql.json  (extraer-mysql.cjs: esquema REAL, solo lectura)
 *   - datos/esquema-codigo.json (analizar-codigo.cjs: entidades, migraciones, vínculos)
 *   - tools/db-docs/dominios.json (único insumo manual: dominio y función de cada tabla)
 * No se conecta a ninguna base. Salida en docs/database/modelo/.
 *
 * Uso (desde sistema-odontologico/api):  node tools/db-docs/generar.cjs
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { parsearCreateTable, normalizarTipo, normalizarDefecto } = require('./sql-esquema.cjs');

const API = path.resolve(__dirname, '..', '..');
const arg = (n) => { const i = process.argv.indexOf(n); return i >= 0 ? path.resolve(process.argv[i + 1]) : undefined; };
// --datos / --salida solo para pruebas (p. ej. con datos alterados a propósito en una carpeta temporal).
const OUT = arg('--salida') || path.join(API, 'docs', 'database', 'modelo');
const DATOS = arg('--datos') || path.join(API, 'docs', 'database', 'modelo', 'datos');
const mysql = JSON.parse(fs.readFileSync(path.join(DATOS, 'esquema-mysql.json'), 'utf8'));
const codigo = JSON.parse(fs.readFileSync(path.join(DATOS, 'esquema-codigo.json'), 'utf8'));
const catalogo = JSON.parse(fs.readFileSync(path.join(__dirname, 'dominios.json'), 'utf8'));

const escribir = (rel, contenido) => {
  const p = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, contenido.replace(/\r\n/g, '\n'));
};
const agrupar = (lista, clave) => lista.reduce((m, x) => ((m[x[clave]] = m[x[clave]] || []).push(x), m), {});
const mismoConjunto = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
const fechaCorta = mysql.origen.extraidoEn.slice(0, 10);

// ---------------------------------------------------------------- modelo desde MySQL
const colsPorTabla = agrupar(mysql.columnas, 'tabla');
const idxPorTabla = agrupar(mysql.indices, 'tabla');
const fkPorTabla = agrupar(mysql.fks, 'tabla');
const chkPorTabla = agrupar(mysql.checks, 'tabla');
const dominioDe = (t) => (catalogo.tablas[t] && catalogo.tablas[t].dominio) || 'sin_clasificar';
const entidadPorTabla = Object.fromEntries(codigo.entidades.map((e) => [e.tabla, e]));

const tablas = mysql.tablas.filter((t) => t.tipo === 'BASE TABLE').map((t) => {
  const indices = Object.values(agrupar(idxPorTabla[t.nombre] || [], 'nombre')).map((filas) => ({
    nombre: filas[0].nombre, unico: Number(filas[0].noUnico) === 0, tipo: filas[0].tipo,
    columnas: filas.sort((a, b) => a.orden - b.orden).map((f) => f.columna || `(${f.expresion})`),
  }));
  const fks = Object.values(agrupar(fkPorTabla[t.nombre] || [], 'nombre')).map((filas) => {
    filas.sort((a, b) => a.orden - b.orden);
    return { nombre: filas[0].nombre, columnas: filas.map((f) => f.columna), tablaRef: filas[0].tablaRef, columnasRef: filas.map((f) => f.columnaRef), onDelete: filas[0].onDelete, onUpdate: filas[0].onUpdate };
  });
  const pk = (indices.find((i) => i.nombre === 'PRIMARY') || { columnas: [] }).columnas;
  const columnas = (colsPorTabla[t.nombre] || []).map((c) => ({
    nombre: c.nombre, tipo: c.tipo, nullable: c.nullable === 'YES', defecto: c.valorDefecto,
    extra: (c.extra || '').replace(/DEFAULT_GENERATED\s*/i, '').trim(), comentario: c.comentario || '',
    collation: c.collation, pk: pk.includes(c.nombre),
    fk: fks.filter((f) => f.columnas.includes(c.nombre)).map((f) => `${f.tablaRef}.${f.columnasRef[f.columnas.indexOf(c.nombre)]}`),
    unico: indices.some((i) => i.unico && i.nombre !== 'PRIMARY' && i.columnas.includes(c.nombre)),
  }));
  const info = catalogo.tablas[t.nombre] || {};
  return {
    nombre: t.nombre, dominio: dominioDe(t.nombre), clase: info.clase || 'sin clasificar', funcion: info.funcion || '(sin descripción en dominios.json)',
    engine: t.engine, collation: t.collation, columnas, pk, indices: indices.filter((i) => i.nombre !== 'PRIMARY'), fks,
    checks: (chkPorTabla[t.nombre] || []).map((c) => ({ nombre: c.nombre, expresion: c.expresion })),
    ddl: mysql.ddl[t.nombre],
  };
});
const T = Object.fromEntries(tablas.map((t) => [t.nombre, t]));

// ---------------------------------------------------------------- multitenancy
const fkCompuestaClinica = (f) => f.columnas.includes('clinic_id') && f.columnasRef[f.columnas.indexOf('clinic_id')] === 'clinic_id';
for (const t of tablas) {
  const col = t.columnas.find((c) => c.nombre === 'clinic_id');
  const fkClinica = t.fks.some((f) => f.tablaRef === 'clinics' && f.columnas.includes('clinic_id'));
  const opcional = col && col.nullable;
  if (t.nombre === 'clinics') t.tenancy = { tipo: 'raiz', etiqueta: 'Raíz del tenant' };
  else if (col && fkClinica) t.tenancy = opcional ? { tipo: 'clinica-opcional', etiqueta: 'Clínica opcional' } : { tipo: 'clinica', etiqueta: 'Por clínica' };
  else if (col) t.tenancy = { tipo: 'clinica-sin-fk', etiqueta: 'clinic_id sin FK' };
  else t.tenancy = { tipo: 'compartida', etiqueta: 'Compartida' };
}
// Sin FK directa a clinics pero con FK compuesta (clinic_id, x) → tabla por clínica: anclada por transitividad.
for (let cambio = true; cambio;) {
  cambio = false;
  for (const t of tablas.filter((x) => x.tenancy.tipo === 'clinica-sin-fk')) {
    const via = t.fks.find((f) => fkCompuestaClinica(f) && T[f.tablaRef] && ['clinica', 'clinica-opcional'].includes(T[f.tablaRef].tenancy.tipo));
    if (via) {
      t.tenancy = { tipo: 'clinica', etiqueta: 'Por clínica', via: `anclada a clinics por la FK compuesta ${via.nombre} → ${via.tablaRef}` };
      cambio = true;
    }
  }
}
const porClinica = (n) => T[n] && ['clinica', 'clinica-opcional'].includes(T[n].tenancy.tipo);

// ---------------------------------------------------------------- relaciones y cardinalidad
const relaciones = [];
for (const t of tablas) for (const f of t.fks) {
  const nulables = f.columnas.some((c) => t.columnas.find((x) => x.nombre === c).nullable);
  const unicas = [{ columnas: t.pk }, ...t.indices.filter((i) => i.unico)].some((i) => i.columnas.length && i.columnas.every((c) => f.columnas.includes(c)));
  let aislamiento;
  if (f.tablaRef === 'clinics') aislamiento = { tipo: 'tenant', texto: 'Ancla al tenant (clinics)' };
  else if (f.columnas.includes('clinic_id') && f.columnasRef.includes('clinic_id') && f.columnasRef[f.columnas.indexOf('clinic_id')] === 'clinic_id')
    aislamiento = { tipo: 'misma-clinica', texto: 'FK compuesta con clinic_id: la base garantiza la misma clínica' };
  else if (porClinica(t.nombre) && porClinica(f.tablaRef)) aislamiento = { tipo: 'alerta', texto: 'FK simple entre tablas por clínica: la base NO garantiza la misma clínica' };
  else if (porClinica(t.nombre)) aislamiento = { tipo: 'a-compartida', texto: 'Referencia a tabla compartida' };
  else if (porClinica(f.tablaRef)) aislamiento = { tipo: 'compartida-a-clinica', texto: 'Tabla compartida que referencia una tabla por clínica' };
  else aislamiento = { tipo: 'global', texto: 'Entre tablas compartidas' };
  relaciones.push({
    nombre: f.nombre, hija: t.nombre, columnas: f.columnas, padre: f.tablaRef, columnasRef: f.columnasRef,
    cardinalidadPadre: nulables ? '0..1' : '1', cardinalidadHija: unicas ? '0..1' : '0..*',
    tipo: unicas ? '1:1' : '1:N', opcional: nulables, onDelete: f.onDelete, onUpdate: f.onUpdate, aislamiento,
    autoreferencia: t.nombre === f.tablaRef,
  });
}

// ---------------------------------------------------------------- comparaciones
const discrepancias = [];
const agregar = (comparacion, severidad, tabla, elemento, detalle) => discrepancias.push({ comparacion, severidad, tabla, elemento, detalle });
const normChk = (s) => String(s).toLowerCase().replace(/_utf8mb4|_ascii|_latin1|_binary/g, '').replace(/\\'/g, "'").replace(/[`()\s]/g, '');
const normRegla = (r) => (r || 'RESTRICT').toUpperCase().replace('NO ACTION', 'RESTRICT');
const equivTipo = (a, b) => {
  const x = normalizarTipo(a).replace(/^tinyint\(1\)/, 'tinyint'), y = normalizarTipo(b).replace(/^tinyint\(1\)/, 'tinyint');
  return x === y;
};
const reales = Object.fromEntries(tablas.map((t) => [t.nombre, parsearCreateTable(t.ddl, 'mysql')]));
const MIG = codigo.esquemaMigraciones.tablas;

// 1) MySQL ↔ migraciones (esquema reproducido sentencia por sentencia)
for (const n of Object.keys(reales)) {
  if (!MIG[n]) {
    if (n === 'migrations') agregar('mysql-migraciones', 'informativa', n, 'tabla', 'Tabla técnica creada por el runner de TypeORM, no por una migración del proyecto (esperado).');
    else agregar('mysql-migraciones', 'alta', n, 'tabla', 'Existe en MySQL pero ninguna migración la crea.');
    continue;
  }
  const r = reales[n], m = MIG[n];
  for (const c of Object.keys(r.columnas)) if (!m.columnas[c]) agregar('mysql-migraciones', 'alta', n, `columna ${c}`, 'Existe en MySQL pero no en las migraciones.');
  for (const c of Object.keys(m.columnas)) {
    const cm = m.columnas[c], cr = r.columnas[c];
    if (!cr) { agregar('mysql-migraciones', 'alta', n, `columna ${c}`, `La migración ${m.origen.columnas[c]} la define pero no existe en MySQL.`); continue; }
    if (!equivTipo(cm.tipo, cr.tipo)) agregar('mysql-migraciones', 'alta', n, `columna ${c}`, `Tipo: migración «${cm.tipo}» / MySQL «${cr.tipo}».`);
    else if (normalizarTipo(cm.tipo) !== normalizarTipo(cr.tipo)) agregar('mysql-migraciones', 'informativa', n, `columna ${c}`, `Ancho de visualización: migración «${cm.tipo}» / MySQL «${cr.tipo}» (mismo almacenamiento).`);
    if (cm.nullable !== cr.nullable) agregar('mysql-migraciones', 'alta', n, `columna ${c}`, `Nulabilidad: migración ${cm.nullable ? 'NULL' : 'NOT NULL'} / MySQL ${cr.nullable ? 'NULL' : 'NOT NULL'}.`);
    const dm = cm.defecto === undefined && cm.nullable ? null : cm.defecto, dr = cr.defecto === undefined && cr.nullable ? null : cr.defecto;
    if (String(dm) !== String(dr)) agregar('mysql-migraciones', 'alta', n, `columna ${c}`, `Default: migración ${dm === undefined ? '(ninguno)' : String(dm)} / MySQL ${dr === undefined ? '(ninguno)' : String(dr)}.`);
    if (cm.autoIncremento !== cr.autoIncremento) agregar('mysql-migraciones', 'alta', n, `columna ${c}`, 'AUTO_INCREMENT distinto.');
    if ((cm.onUpdate || '') !== (cr.onUpdate || '')) agregar('mysql-migraciones', 'alta', n, `columna ${c}`, `ON UPDATE: migración ${cm.onUpdate || '-'} / MySQL ${cr.onUpdate || '-'}.`);
    if (cm.collation && cm.collation !== (cr.collation || r.opciones.collate)) agregar('mysql-migraciones', 'alta', n, `columna ${c}`, `Collation: migración ${cm.collation} / MySQL ${cr.collation || r.opciones.collate}.`);
  }
  if (!mismoConjunto(r.pk, m.pk) || r.pk.join() !== m.pk.join()) agregar('mysql-migraciones', 'alta', n, 'PRIMARY KEY', `Migración (${m.pk.join(', ')}) / MySQL (${r.pk.join(', ')}).`);
  for (const [i, ix] of Object.entries(r.indices)) {
    const im = m.indices[i];
    if (!im) {
      if (r.fks[i] && mismoConjunto(r.fks[i].columnas.slice(0, ix.columnas.length), ix.columnas))
        agregar('mysql-migraciones', 'informativa', n, `índice ${i}`, 'Índice creado implícitamente por MySQL para la FK del mismo nombre (no figura en la migración; esperado).');
      else agregar('mysql-migraciones', 'alta', n, `índice ${i}`, 'Existe en MySQL pero no en las migraciones.');
    } else if (im.unico !== ix.unico || im.columnas.join() !== ix.columnas.join())
      agregar('mysql-migraciones', 'alta', n, `índice ${i}`, `Migración ${im.unico ? 'UNIQUE ' : ''}(${im.columnas.join(', ')}) / MySQL ${ix.unico ? 'UNIQUE ' : ''}(${ix.columnas.join(', ')}).`);
  }
  for (const i of Object.keys(m.indices)) if (!r.indices[i]) agregar('mysql-migraciones', 'alta', n, `índice ${i}`, `La migración ${m.origen.indices[i]} lo define pero no existe en MySQL.`);
  for (const [k, fr] of Object.entries(r.fks)) {
    const fm = m.fks[k];
    if (!fm) { agregar('mysql-migraciones', 'alta', n, `FK ${k}`, 'Existe en MySQL pero no en las migraciones.'); continue; }
    if (fm.columnas.join() !== fr.columnas.join() || fm.tablaRef !== fr.tablaRef || fm.columnasRef.join() !== fr.columnasRef.join())
      agregar('mysql-migraciones', 'alta', n, `FK ${k}`, `Migración (${fm.columnas}) → ${fm.tablaRef}(${fm.columnasRef}) / MySQL (${fr.columnas}) → ${fr.tablaRef}(${fr.columnasRef}).`);
    if (normRegla(fm.onDelete) !== normRegla(fr.onDelete) || normRegla(fm.onUpdate) !== normRegla(fr.onUpdate))
      agregar('mysql-migraciones', 'alta', n, `FK ${k}`, `Reglas: migración ON DELETE ${fm.onDelete} ON UPDATE ${fm.onUpdate} / MySQL ON DELETE ${fr.onDelete} ON UPDATE ${fr.onUpdate}.`);
  }
  for (const k of Object.keys(m.fks)) if (!r.fks[k]) agregar('mysql-migraciones', 'alta', n, `FK ${k}`, `La migración ${m.origen.fks[k]} la define pero no existe en MySQL.`);
  for (const [k, e] of Object.entries(r.checks)) {
    if (m.checks[k] === undefined) agregar('mysql-migraciones', 'alta', n, `CHECK ${k}`, 'Existe en MySQL pero no en las migraciones.');
    else if (normChk(m.checks[k]) !== normChk(e)) agregar('mysql-migraciones', 'informativa', n, `CHECK ${k}`, `MySQL reescribe la expresión; la comparación textual normalizada no coincide. Revisar a mano: migración «${m.checks[k]}» / MySQL «${e}».`);
  }
  for (const k of Object.keys(m.checks)) if (r.checks[k] === undefined) agregar('mysql-migraciones', 'alta', n, `CHECK ${k}`, `La migración ${m.origen.checks[k]} lo define pero no existe en MySQL.`);
  if (m.opciones.engine && m.opciones.engine !== r.opciones.engine) agregar('mysql-migraciones', 'alta', n, 'ENGINE', `Migración ${m.opciones.engine} / MySQL ${r.opciones.engine}.`);
  if (m.opciones.collate && m.opciones.collate !== r.opciones.collate) agregar('mysql-migraciones', 'alta', n, 'COLLATE', `Migración ${m.opciones.collate} / MySQL ${r.opciones.collate}.`);
}
for (const n of Object.keys(MIG)) if (!reales[n]) agregar('mysql-migraciones', 'alta', n, 'tabla', `La migración ${MIG[n].origen.tabla} la crea pero no existe en MySQL.`);

// Registro de migraciones: tabla `migrations` ↔ archivos ↔ baseline.registry.ts
const aplicadas = mysql.migracionesAplicadas.map((m) => m.name);
for (const mig of codigo.migraciones) {
  if (!aplicadas.includes(mig.clase)) agregar('registro-migraciones', 'alta', '(migrations)', mig.clase, `El archivo ${mig.archivo} no figura como aplicado en MySQL.`);
  if (!codigo.registroBaseline.includes(mig.archivo)) agregar('registro-migraciones', 'media', '(baseline.registry.ts)', mig.clase, `${mig.archivo} no está en el manifiesto B5.`);
}
for (const a of mysql.migracionesAplicadas) {
  const mig = codigo.migraciones.find((m) => m.clase === a.name);
  if (!mig) agregar('registro-migraciones', 'alta', '(migrations)', a.name, 'Registrada como aplicada en MySQL pero sin archivo en el repositorio.');
  else if (String(a.timestamp) !== String(mig.timestamp)) agregar('registro-migraciones', 'media', '(migrations)', a.name, `Timestamp registrado ${a.timestamp} / archivo ${mig.timestamp}.`);
}

// 2) MySQL ↔ entidades TypeORM
for (const e of codigo.entidades) {
  const v = codigo.vinculos.porClase[e.clase] || {};
  const t = T[e.tabla];
  if (!t) {
    agregar('mysql-entidades', v.cargadaEnRuntime ? 'alta' : 'media', e.tabla, 'tabla',
      `La entidad ${e.clase} (${e.archivo}) apunta a una tabla que no existe en MySQL ni en las migraciones.` +
      (v.cargadaEnRuntime ? ` La registra ${v.modulos.join(', ')}, que AppModule carga: cualquier consulta de sus servicios (${v.servicios.join(', ') || '-'}) fallará con ER_NO_SUCH_TABLE.` : ' Ningún módulo cargado la registra.'));
    continue;
  }
  const r = reales[e.tabla];
  for (const c of e.columnas) {
    const cr = t.columnas.find((x) => x.nombre === c.nombre);
    if (!cr) { agregar('mysql-entidades', 'alta', e.tabla, `columna ${c.nombre}`, `La entidad ${e.clase}.${c.propiedad} la mapea pero no existe en MySQL.`); continue; }
    if (!equivTipo(c.tipo, cr.tipo)) {
      const soloAncho = normalizarTipo(c.tipo).split('(')[0] === normalizarTipo(cr.tipo).split('(')[0];
      agregar('mysql-entidades', soloAncho ? 'baja' : 'media', e.tabla, `columna ${c.nombre}`, `Tipo: entidad «${c.tipo}» / MySQL «${cr.tipo}».`);
    }
    if (c.nullable !== cr.nullable) agregar('mysql-entidades', 'media', e.tabla, `columna ${c.nombre}`, `Nulabilidad: entidad ${c.nullable ? 'nullable' : 'NOT NULL'} / MySQL ${cr.nullable ? 'NULL' : 'NOT NULL'}.`);
    if (c.primaria !== cr.pk) agregar('mysql-entidades', 'alta', e.tabla, `columna ${c.nombre}`, `Clave primaria: entidad ${c.primaria ? 'sí' : 'no'} / MySQL ${cr.pk ? 'sí' : 'no'}.`);
    const autoReal = /auto_increment/i.test(cr.extra);
    if (!!c.generada !== autoReal) agregar('mysql-entidades', 'media', e.tabla, `columna ${c.nombre}`, `Autoincremento: entidad ${c.generada ? 'sí' : 'no'} / MySQL ${autoReal ? 'sí' : 'no'}.`);
    const dr = normalizarDefecto(cr.defecto);
    if (c.defecto !== undefined && dr !== undefined && dr !== null && String(c.defecto) !== String(dr))
      agregar('mysql-entidades', 'baja', e.tabla, `columna ${c.nombre}`, `Default: entidad ${c.defecto} / MySQL ${dr}.`);
  }
  for (const cr of t.columnas) if (!e.columnas.some((c) => c.nombre === cr.nombre)) {
    const obligatoria = !cr.nullable && (cr.defecto === null || cr.defecto === undefined) && !/auto_increment/i.test(cr.extra);
    agregar('mysql-entidades', obligatoria ? 'media' : 'baja', e.tabla, `columna ${cr.nombre}`,
      `Existe en MySQL pero la entidad ${e.clase} no la mapea${obligatoria ? ' y es NOT NULL sin default: un INSERT por TypeORM fallaría' : ''}.`);
  }
  for (const f of e.fks) if (!t.fks.some((x) => x.tablaRef === f.tablaRef && mismoConjunto(x.columnas, f.columnas)))
    agregar('mysql-entidades', 'media', e.tabla, `FK (${f.columnas})`, `La entidad declara una relación con FK hacia ${f.tablaRef}(${f.columnasRef}) que no existe en MySQL.`);
  const sinRelacion = t.fks.filter((x) => !e.fks.some((f) => f.tablaRef === x.tablaRef && mismoConjunto(x.columnas, f.columnas)));
  if (sinRelacion.length) agregar('mysql-entidades', 'informativa', e.tabla, 'relaciones',
    `${sinRelacion.length} de ${t.fks.length} FK de MySQL no tienen relación TypeORM en ${e.clase} (se usan columnas *_id planas; la integridad la da la base): ${sinRelacion.map((x) => x.nombre).join(', ')}.`);
  for (const i of e.indices) {
    const enReal = [{ nombre: 'PRIMARY', unico: true, columnas: t.pk }, ...t.indices].find((x) => x.unico === i.unico && x.columnas.join() === i.columnas.join());
    if (!enReal) agregar('mysql-entidades', 'baja', e.tabla, `índice ${i.nombre}`, `La entidad declara ${i.unico ? 'UNIQUE ' : ''}(${i.columnas.join(', ')}) y MySQL no tiene un índice equivalente.`);
    else if (i.explicito && enReal.nombre !== i.nombre) agregar('mysql-entidades', 'baja', e.tabla, `índice ${i.nombre}`, `Mismo índice con otro nombre en MySQL (${enReal.nombre}).`);
  }
  const noDeclarados = t.indices.filter((x) => !e.indices.some((i) => i.unico === x.unico && i.columnas.join() === x.columnas.join()) && !(r.fks[x.nombre]));
  if (noDeclarados.length) agregar('mysql-entidades', 'informativa', e.tabla, 'índices',
    `${noDeclarados.length} índice(s) de MySQL no declarados en ${e.clase}: ${noDeclarados.map((x) => x.nombre).join(', ')}.`);
}
for (const t of tablas) if (!entidadPorTabla[t.nombre])
  agregar('mysql-entidades', t.nombre === 'migrations' ? 'informativa' : 'media', t.nombre, 'tabla', t.nombre === 'migrations' ? 'Tabla técnica de TypeORM sin entidad (esperado).' : 'Tabla sin entidad TypeORM.');
for (const t of tablas) if (t.tenancy.tipo === 'clinica-sin-fk') agregar('multitenancy', 'media', t.nombre, 'clinic_id', 'Tiene clinic_id sin FK a clinics.');
for (const r of relaciones) if (r.aislamiento.tipo === 'alerta') agregar('multitenancy', 'media', r.hija, `FK ${r.nombre}`, `${r.aislamiento.texto} (→ ${r.padre}).`);

for (const o of catalogo.observacionesManuales || []) agregar('revision-manual', o.severidad, o.tabla, 'revisión manual', `${o.detalle} (${o.fecha})`);
const SEVERIDAD = { alta: 0, media: 1, baja: 2, informativa: 3 };
discrepancias.sort((a, b) => SEVERIDAD[a.severidad] - SEVERIDAD[b.severidad] || a.comparacion.localeCompare(b.comparacion) || a.tabla.localeCompare(b.tabla));

// ---------------------------------------------------------------- vínculos con el código
for (const t of tablas) {
  const e = entidadPorTabla[t.nombre];
  const v = e ? codigo.vinculos.porClase[e.clase] : null;
  const m = MIG[t.nombre];
  t.codigo = {
    entidad: e ? { clase: e.clase, archivo: e.archivo } : null,
    modulos: v ? v.modulos : [], servicios: v ? v.servicios : [], controladores: v ? v.controladores : [], otros: v ? v.otros : [],
    migracion: m ? m.origen.tabla : null,
    migracionArchivo: m ? (codigo.migraciones.find((x) => x.clase === m.origen.tabla) || {}).archivo : null,
    modificadaPor: m ? [...new Set(m.origen.modificaciones.map((x) => x.origen))] : [],
  };
  t.discrepancias = discrepancias.filter((d) => d.tabla === t.nombre);
}
const entidadesSinTabla = codigo.entidades.filter((e) => !T[e.tabla]).map((e) => ({ clase: e.clase, tabla: e.tabla, archivo: e.archivo, ...codigo.vinculos.porClase[e.clase] }));

const dominios = [...catalogo.dominios];
if (tablas.some((t) => t.dominio === 'sin_clasificar')) dominios.push({ id: 'sin_clasificar', nombre: 'Sin clasificar', color: '#999', modulos: [], descripcion: 'Tablas nuevas sin entrada en dominios.json.' });
for (const d of dominios) d.tablas = tablas.filter((t) => t.dominio === d.id).map((t) => t.nombre);

const conteo = (comp) => Object.fromEntries(Object.keys(SEVERIDAD).map((s) => [s, discrepancias.filter((d) => d.comparacion === comp && d.severidad === s).length]));
const resumen = {
  tablas: tablas.length, columnas: tablas.reduce((n, t) => n + t.columnas.length, 0), relaciones: relaciones.length,
  relaciones11: relaciones.filter((r) => r.tipo === '1:1').length, relacionesCompuestas: relaciones.filter((r) => r.columnas.length > 1).length,
  indices: tablas.reduce((n, t) => n + t.indices.length + (t.pk.length ? 1 : 0), 0), checks: tablas.reduce((n, t) => n + t.checks.length, 0),
  ddl: Object.keys(mysql.ddl).length, entidades: codigo.entidades.length, migraciones: codigo.migraciones.length, migracionesAplicadas: aplicadas.length,
  porClinica: tablas.filter((t) => t.tenancy.tipo === 'clinica').length, clinicaOpcional: tablas.filter((t) => t.tenancy.tipo === 'clinica-opcional').length,
  compartidas: tablas.filter((t) => t.tenancy.tipo === 'compartida').length,
  fkMismaClinica: relaciones.filter((r) => r.aislamiento.tipo === 'misma-clinica').length,
  fkAlerta: relaciones.filter((r) => r.aislamiento.tipo === 'alerta').length,
  discrepancias: { 'mysql-migraciones': conteo('mysql-migraciones'), 'mysql-entidades': conteo('mysql-entidades'), 'registro-migraciones': conteo('registro-migraciones'), multitenancy: conteo('multitenancy'), 'revision-manual': conteo('revision-manual') },
};

// ---------------------------------------------------------------- Mermaid
const mTipo = (t) => t.replace(/^enum\(.*\)$/, 'enum').replace(/\s+/g, '_').replace(/,/g, '_').replace(/'/g, '');
function mermaid(nombres, titulo) {
  const set = new Set(nombres);
  const rels = relaciones.filter((r) => set.has(r.hija) || set.has(r.padre));
  const externas = [...new Set(rels.flatMap((r) => [r.hija, r.padre]).filter((n) => !set.has(n)))].sort();
  const lin = [`---`, `title: ${titulo}`, `---`, 'erDiagram'];
  for (const n of [...nombres, ...externas]) {
    const t = T[n];
    const ext = !set.has(n);
    lin.push(`  ${n} {`);
    for (const c of t.columnas) {
      if (ext && !c.pk) continue;
      const k = [c.pk && 'PK', c.fk.length && 'FK', c.unico && 'UK'].filter(Boolean).join(', ');
      const nota = [c.nullable ? 'NULL' : '', ext ? 'tabla de otro dominio' : ''].filter(Boolean).join('; ');
      lin.push(`    ${mTipo(c.tipo)} ${c.nombre}${k ? ' ' + k : ''}${nota ? ` "${nota}"` : ''}`);
    }
    lin.push('  }');
  }
  for (const r of rels) lin.push(`  ${r.padre} ${r.cardinalidadPadre === '1' ? '||' : '|o'}--${r.cardinalidadHija === '0..1' ? 'o|' : 'o{'} ${r.hija} : "${r.nombre}"`);
  return lin.join('\n') + '\n';
}
const mmdIndice = [];
escribir('der/completo.mmd', mermaid(tablas.map((t) => t.nombre), `DER completo — ${mysql.origen.base} (${fechaCorta})`));
for (const d of dominios) if (d.tablas.length) {
  escribir(`der/${d.id}.mmd`, mermaid(d.tablas, `${d.nombre} — ${mysql.origen.base} (${fechaCorta})`));
  mmdIndice.push(d);
}
escribir('der/DER.md', [
  `# DER del modelo de datos`, '',
  `> Generado por \`tools/db-docs/generar.cjs\` desde el esquema real de \`${mysql.origen.base}\` (${mysql.origen.servidor}, ${fechaCorta}). No editar a mano: regenerar.`,
  `> Cada diagrama de dominio incluye, con solo su clave primaria, las tablas de otros dominios que referencia o que lo referencian.`,
  `> Cardinalidad: \`||\` exactamente uno · \`|o\` cero o uno (FK nullable) · \`o{\` cero o muchos · \`o|\` cero o uno (FK con índice único: 1:1).`, '',
  ...mmdIndice.flatMap((d) => [`## ${d.nombre}`, '', d.descripcion, '', '```mermaid', fs.readFileSync(path.join(OUT, 'der', `${d.id}.mmd`), 'utf8').trim(), '```', '']),
  `## Completo`, '', `Ver \`completo.mmd\` (${tablas.length} tablas, ${relaciones.length} relaciones). Es grande para la vista previa de GitHub; para navegarlo usar el explorador (\`../explorador/index.html\`).`, '',
].join('\n'));

// ---------------------------------------------------------------- DBML
const q = (s) => String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
function dbml() {
  const lin = [`// Generado por tools/db-docs/generar.cjs desde ${mysql.origen.base} (${fechaCorta}). No editar a mano.`,
    `// Abrir en dbdiagram.io (pegar el contenido) o con la extensión DBML de VS Code. Uso local: no publicar.`, '',
    `Project odontologia {`, `  database_type: 'MySQL'`, `  Note: 'Esquema real de ${mysql.origen.base}, ${mysql.origen.servidor}. ${tablas.length} tablas, ${relaciones.length} relaciones.'`, `}`, ''];
  for (const t of tablas) {
    lin.push(`Table ${t.nombre} [note: '${q(t.funcion)} [${t.tenancy.etiqueta}]'] {`);
    for (const c of t.columnas) {
      const a = [];
      if (c.pk && t.pk.length === 1) a.push('pk');
      if (/auto_increment/i.test(c.extra)) a.push('increment');
      a.push(c.nullable ? 'null' : 'not null');
      if (c.defecto !== null && c.defecto !== undefined) a.push(/^-?\d+(\.\d+)?$/.test(c.defecto) ? `default: ${c.defecto}` : /^CURRENT_TIMESTAMP/i.test(c.defecto) ? `default: \`${c.defecto}\`` : `default: '${q(c.defecto)}'`);
      if (c.comentario) a.push(`note: '${q(c.comentario)}'`);
      lin.push(`  ${c.nombre} "${c.tipo.replace(/"/g, "'")}" [${a.join(', ')}]`);
    }
    const idx = [...(t.pk.length > 1 ? [{ columnas: t.pk, pk: true }] : []), ...t.indices];
    if (idx.length) {
      lin.push('  indexes {');
      for (const i of idx) lin.push(`    (${i.columnas.join(', ')}) [${i.pk ? 'pk' : [i.unico && 'unique', `name: '${i.nombre}'`].filter(Boolean).join(', ')}]`);
      lin.push('  }');
    }
    lin.push('}', '');
  }
  for (const r of relaciones) {
    const cols = (t, c) => (c.length > 1 ? `${t}.(${c.join(', ')})` : `${t}.${c[0]}`);
    lin.push(`Ref ${r.nombre}: ${cols(r.hija, r.columnas)} ${r.tipo === '1:1' ? '-' : '>'} ${cols(r.padre, r.columnasRef)} [delete: ${r.onDelete.toLowerCase()}, update: ${r.onUpdate.toLowerCase()}]`);
  }
  lin.push('');
  for (const d of dominios) if (d.tablas.length) lin.push(`TableGroup ${d.id} {`, ...d.tablas.map((n) => `  ${n}`), '}', '');
  return lin.join('\n');
}
escribir('der/esquema.dbml', dbml());

// ---------------------------------------------------------------- DDL por tabla
for (const t of tablas) {
  escribir(`ddl/${t.nombre}.ddl`, [
    `-- Tabla: ${t.nombre}   Dominio: ${(dominios.find((d) => d.id === t.dominio) || {}).nombre}   Multitenancy: ${t.tenancy.etiqueta}`,
    `-- CAPTURA DE SOLO LECTURA de SHOW CREATE TABLE en ${mysql.origen.base} (${mysql.origen.servidor}), ${mysql.origen.extraidoEn}.`,
    `-- Es documentación, NO un script para ejecutar. La fuente de verdad es la migración${t.codigo.migracion ? ` ${t.codigo.migracion} (${t.codigo.migracionArchivo})` : ' (sin migración: tabla técnica de TypeORM)'}${t.codigo.modificadaPor.length ? `; modificada por ${t.codigo.modificadaPor.join(', ')}` : ''}.`,
    `-- Se omite AUTO_INCREMENT=<n> (contador de filas). Sin datos.`,
    '', t.ddl + ';', '',
  ].join('\n'));
}
escribir('ddl/INDICE.md', [
  '# DDL por tabla', '',
  `Captura de solo lectura de \`SHOW CREATE TABLE\` en \`${mysql.origen.base}\` (${mysql.origen.servidor}, ${fechaCorta}). Un archivo \`.ddl\` por tabla; la extensión no es \`.sql\` a propósito: el \`.gitignore\` excluye \`*.sql\` (volcados) y estos archivos no son scripts ejecutables. La fuente de verdad sigue siendo cada migración.`, '',
  '| Tabla | Dominio | Multitenancy | Migración que la crea | Modificada por |', '|---|---|---|---|---|',
  ...tablas.map((t) => `| [${t.nombre}](${t.nombre}.ddl) | ${(dominios.find((d) => d.id === t.dominio) || {}).nombre} | ${t.tenancy.etiqueta} | ${t.codigo.migracion || '—'} | ${t.codigo.modificadaPor.join(', ') || '—'} |`), '',
].join('\n'));

// ---------------------------------------------------------------- diccionario de datos
const esc = (s) => String(s === null || s === undefined ? '' : s).replace(/\|/g, '\\|').replace(/\n/g, ' ');
const nombreDominio = (id) => (dominios.find((d) => d.id === id) || {}).nombre || id;
const dic = [
  '# Diccionario de datos', '',
  `> Generado por \`tools/db-docs/generar.cjs\` desde el esquema real de \`${mysql.origen.base}\` (${mysql.origen.servidor}, extraído ${mysql.origen.extraidoEn}), contrastado con las migraciones y las entidades TypeORM. No editar a mano: la función de cada tabla se mantiene en \`tools/db-docs/dominios.json\`.`, '',
  '## Resumen', '',
  `| Elemento | Cantidad |`, '|---|---|',
  `| Tablas | ${resumen.tablas} |`, `| Columnas | ${resumen.columnas} |`, `| Relaciones (FK) | ${resumen.relaciones} (${resumen.relacionesCompuestas} compuestas, ${resumen.relaciones11} 1:1) |`,
  `| Índices (incluye PRIMARY) | ${resumen.indices} |`, `| Restricciones CHECK | ${resumen.checks} |`, `| Entidades TypeORM | ${resumen.entidades} |`, `| Migraciones (archivos / aplicadas) | ${resumen.migraciones} / ${resumen.migracionesAplicadas} |`, '',
  '## Multitenancy', '',
  '- **Raíz del tenant:** `clinics`.',
  `- **Por clínica (${resumen.porClinica}):** tienen \`clinic_id NOT NULL\` con FK a \`clinics\`. Toda consulta del servicio filtra por la clínica del contexto; un recurso de otra clínica responde 404.`,
  `- **Clínica opcional (${resumen.clinicaOpcional}):** \`clinic_id\` nullable (eventos de plataforma sin clínica).`,
  `- **Compartidas (${resumen.compartidas}):** sin \`clinic_id\`: identidad global (una cuenta sirve a varias clínicas), catálogos globales y tablas técnicas.`,
  `- **Aislamiento en la base:** ${resumen.fkMismaClinica} FK son compuestas \`(clinic_id, x) → (clinic_id, id)\`: MySQL impide que una fila apunte a otra de una clínica distinta. Las tablas destino tienen \`UNIQUE(clinic_id, id)\` para eso. FK simples entre tablas por clínica: **${resumen.fkAlerta}**.`, '',
  '| Tabla | Dominio | Clasificación | Multitenancy | FK compuestas misma clínica |', '|---|---|---|---|---|',
  ...tablas.map((t) => `| [${t.nombre}](#${t.nombre}) | ${nombreDominio(t.dominio)} | ${t.clase} | ${t.tenancy.etiqueta} | ${relaciones.filter((r) => r.hija === t.nombre && r.aislamiento.tipo === 'misma-clinica').length} |`), '',
];
for (const d of dominios) {
  if (!d.tablas.length) continue;
  dic.push(`## ${d.nombre}`, '', d.descripcion, '', `Módulos responsables: ${d.modulos.map((m) => `\`${m}\``).join(', ') || '—'}. Diagrama: [der/${d.id}.mmd](der/${d.id}.mmd).`, '');
  for (const n of d.tablas) {
    const t = T[n];
    dic.push(`### ${n}`, '', t.funcion, '',
      `- **Multitenancy:** ${t.tenancy.etiqueta} · **Clasificación:** ${t.clase} · **Engine/collation:** ${t.engine} / ${t.collation}`,
      `- **Clave primaria:** (${t.pk.join(', ')})`,
      `- **Entidad:** ${t.codigo.entidad ? `\`${t.codigo.entidad.clase}\` (${t.codigo.entidad.archivo})` : '—'} · **Migración:** ${t.codigo.migracion ? `\`${t.codigo.migracion}\`` : '—'}${t.codigo.modificadaPor.length ? ` (modificada por ${t.codigo.modificadaPor.map((x) => `\`${x}\``).join(', ')})` : ''}`,
      `- **Módulo Nest:** ${t.codigo.modulos.map((x) => `\`${x}\``).join(', ') || '—'} · **Servicios:** ${t.codigo.servicios.map((x) => `\`${x}\``).join(', ') || '—'}`,
      `- **DDL:** [ddl/${n}.ddl](ddl/${n}.ddl)`, '',
      '| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |', '|---|---|---|---|---|---|---|',
      ...t.columnas.map((c) => `| \`${c.nombre}\` | ${esc(c.tipo)} | ${c.nullable ? 'sí' : 'no'} | ${esc(c.defecto)} | ${esc(c.extra)} | ${[c.pk && 'PK', c.fk.length && 'FK', c.unico && 'UK'].filter(Boolean).join(' ')} | ${c.fk.map((x) => `\`${x}\``).join(', ')} |`), '');
    const sal = relaciones.filter((r) => r.hija === n), ent = relaciones.filter((r) => r.padre === n && r.hija !== n);
    if (sal.length) dic.push('**Referencia a:**', '', ...sal.map((r) => `- \`${r.nombre}\`: (${r.columnas.join(', ')}) → [${r.padre}](#${r.padre})(${r.columnasRef.join(', ')}) · ${r.tipo}, ${r.opcional ? 'opcional' : 'obligatoria'} · ON DELETE ${r.onDelete} · ${r.aislamiento.texto}`), '');
    if (ent.length) dic.push('**Referenciada por:**', '', ...ent.map((r) => `- [${r.hija}](#${r.hija}).(${r.columnas.join(', ')}) — \`${r.nombre}\` (${r.tipo})`), '');
    if (t.indices.length) dic.push('**Índices:**', '', ...t.indices.map((i) => `- \`${i.nombre}\`${i.unico ? ' UNIQUE' : ''} (${i.columnas.join(', ')})`), '');
    if (t.checks.length) dic.push('**CHECK:**', '', ...t.checks.map((c) => `- \`${c.nombre}\`: \`${c.expresion.replace(/`/g, '')}\``), '');
  }
}
escribir('DICCIONARIO_DATOS.md', dic.join('\n'));

// ---------------------------------------------------------------- informe de consistencia
const etiquetaComp = { 'mysql-migraciones': 'MySQL ↔ migraciones', 'mysql-entidades': 'MySQL ↔ entidades TypeORM', 'registro-migraciones': 'Registro de migraciones', multitenancy: 'Multitenancy', 'revision-manual': 'Revisión manual del código' };
const filaConteo = (k) => `| ${etiquetaComp[k]} | ${Object.values(resumen.discrepancias[k]).join(' | ')} |`;
const inf = [
  '# Informe de consistencia: MySQL, migraciones y entidades', '',
  `> Generado por \`tools/db-docs/generar.cjs\` el ${new Date().toISOString().slice(0, 10)}. Esquema real: \`${mysql.origen.base}\` (${mysql.origen.servidor}, extraído ${mysql.origen.extraidoEn}) en una transacción READ ONLY. **Solo documenta: no se corrigió nada.**`, '',
  '## Método', '',
  '1. **Esquema real:** `INFORMATION_SCHEMA` y `SHOW CREATE TABLE`, sin leer filas de datos.',
  `2. **Migraciones:** se ejecutó el \`up()\` de las ${codigo.migraciones.length} migraciones contra un QueryRunner simulado que solo guarda el SQL (ninguna sentencia llegó a MySQL). El esquema resultante se reprodujo sentencia por sentencia (${codigo.migraciones.reduce((n, m) => n + m.sentencias.length, 0)} sentencias DDL, ${codigo.esquemaMigraciones.dml} DML, ${codigo.esquemaMigraciones.noInterpretadas.length} sin interpretar) y se comparó con el \`SHOW CREATE TABLE\` real, ambos con el mismo parser.`,
  `3. **Entidades:** se construyeron los metadatos de las ${codigo.entidades.length} entidades con TypeORM (\`buildMetadatas\`, sin conexión) y se derivó el tipo SQL con el mismo algoritmo que usa \`synchronize\`.`,
  '4. **Registro:** tabla `migrations` ↔ archivos ↔ `baseline.registry.ts` (manifiesto B5).', '',
  '**Severidad:** *alta* = la estructura difiere o algo puede fallar en ejecución · *media* = riesgo de comportamiento distinto · *baja* = diferencia de declaración sin efecto práctico · *informativa* = esperado o de diseño.', '',
  '## Resumen', '',
  '| Comparación | Alta | Media | Baja | Informativa |', '|---|---|---|---|---|',
  ...Object.keys(resumen.discrepancias).map(filaConteo), '',
];
if (entidadesSinTabla.length) inf.push('## Entidades sin tabla', '',
  ...entidadesSinTabla.map((e) => `- \`${e.clase}\` → tabla \`${e.tabla}\` (${e.archivo}). Módulos: ${(e.modulos || []).join(', ') || '—'}; cargada en runtime: **${e.cargadaEnRuntime ? 'sí' : 'no'}**; servicios: ${(e.servicios || []).join(', ') || '—'}; controladores: ${(e.controladores || []).join(', ') || '—'}.`), '');
for (const k of Object.keys(etiquetaComp)) {
  const lista = discrepancias.filter((d) => d.comparacion === k);
  inf.push(`## ${etiquetaComp[k]}`, '');
  if (!lista.length) { inf.push('Sin diferencias.', ''); continue; }
  inf.push('| Severidad | Tabla | Elemento | Detalle |', '|---|---|---|---|', ...lista.map((d) => `| ${d.severidad} | ${esc(d.tabla)} | ${esc(d.elemento)} | ${esc(d.detalle)} |`), '');
}
inf.push('## Limitaciones', '',
  '- La comparación de CHECK es textual tras normalizar; MySQL reescribe las expresiones, así que una diferencia *informativa* requiere revisión a mano, no implica un error.',
  '- El parser cubre la gramática DDL que usan las migraciones actuales (CREATE/ALTER/DROP/RENAME TABLE, CREATE INDEX). Una sentencia no reconocida se reporta arriba como "sin interpretar" y el generador falla en vez de omitirla.',
  '- Los vínculos con servicios se detectan por uso del nombre de la clase de la entidad (sin comentarios); un acceso por SQL crudo a la tabla no aparece.',
  '- Solo se inspeccionó `odontologia_api_test`. `odontologia_api_dev` no se tocó.', '');
escribir('INFORME_CONSISTENCIA.md', inf.join('\n'));

// ---------------------------------------------------------------- explorador HTML (un solo archivo, sin red)
const modeloExplorador = {
  origen: mysql.origen, generadoEn: new Date().toISOString(), resumen, dominios, relaciones, discrepancias, entidadesSinTabla,
  tablas: tablas.map(({ ddl, ...t }) => ({ ...t, ddl })),
  migraciones: codigo.migraciones.map((m) => ({ clase: m.clase, archivo: m.archivo, aplicada: aplicadas.includes(m.clase), tablas: Object.values(MIG).filter((t) => t.origen.tabla === m.clase).map((t) => t.nombre) })),
};
const plantilla = fs.readFileSync(path.join(__dirname, 'explorador.template.html'), 'utf8');
const json = JSON.stringify(modeloExplorador).replace(/</g, '\\u003c');
escribir('explorador/index.html', plantilla.replace('/*__MODELO__*/null', () => json));

console.log(`OK: ${resumen.tablas} tablas, ${resumen.relaciones} relaciones, ${resumen.ddl} DDL, ${discrepancias.length} observaciones -> ${path.relative(API, OUT)}`);
console.log(JSON.stringify(resumen.discrepancias));
