'use strict';
/**
 * Captura el SQL de cada migración SIN base de datos: ejecuta `up()` contra un QueryRunner
 * simulado que solo guarda las sentencias. Las consultas de verificación previa
 * (COUNT sobre information_schema.tables o sobre una tabla) se responden con un estado
 * simulado: tablas creadas por las migraciones anteriores, y tablas vacías.
 * Ninguna sentencia llega a MySQL.
 */
const fs = require('fs');
const path = require('path');

function respuestaSimulada(sql, tablasSimuladas) {
  const plano = sql.replace(/\s+/g, ' ');
  if (/information_schema`?\.`?tables/i.test(plano)) {
    const enLista = /table_name`?\s+IN\s*\(([^)]*)\)/i.exec(plano);
    const igual = /table_name`?\s*=\s*'([^']+)'/i.exec(plano);
    const nombres = enLista
      ? [...enLista[1].matchAll(/'([^']+)'/g)].map((m) => m[1])
      : igual ? [igual[1]] : [];
    const n = nombres.filter((t) => tablasSimuladas.has(t)).length;
    return [{ total: n, row_count: n, count: n, cnt: n }];
  }
  if (/^\s*SELECT\s+COUNT\(\*\)/i.test(plano)) return [{ total: 0, row_count: 0, count: 0, cnt: 0 }];
  // Migraciones de datos (p. ej. 16): un `SELECT id FROM <catálogo>` recibe un id ficticio para poder
  // seguir capturando sus INSERT. Solo afecta a la captura; nada llega a MySQL.
  if (/^\s*SELECT\s+`?id`?\s+FROM/i.test(plano)) return [{ id: 1 }];
  if (/^\s*SELECT/i.test(plano)) return [];
  return { affectedRows: 0 };
}

function aplicarEstado(sql, tablasSimuladas) {
  const crear = /^\s*CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?`?(\w+)`?/i.exec(sql);
  if (crear) tablasSimuladas.add(crear[1]);
  const borrar = /^\s*DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?`?(\w+)`?/i.exec(sql);
  if (borrar) tablasSimuladas.delete(borrar[1]);
  const renombrar = /^\s*RENAME\s+TABLE\s+`?(\w+)`?\s+TO\s+`?(\w+)`?/i.exec(sql);
  if (renombrar) { tablasSimuladas.delete(renombrar[1]); tablasSimuladas.add(renombrar[2]); }
}

async function capturarMigraciones(dirMigraciones) {
  const archivos = fs.readdirSync(dirMigraciones).filter((f) => /^\d+-.*\.ts$/.test(f)).sort();
  const tablasSimuladas = new Set();
  const resultado = [];
  for (const archivo of archivos) {
    const mod = require(path.join(dirMigraciones, archivo));
    const Clase = Object.values(mod).find(
      (v) => typeof v === 'function' && v.prototype && typeof v.prototype.up === 'function',
    );
    if (!Clase) throw new Error(`Sin clase de migración en ${archivo}`);
    const sentencias = [];
    const qr = {
      isReleased: false,
      async query(sql) {
        const texto = String(sql);
        if (!/^\s*SELECT/i.test(texto)) {
          sentencias.push(texto);
          aplicarEstado(texto, tablasSimuladas);
        }
        return respuestaSimulada(texto, tablasSimuladas);
      },
    };
    let error = null;
    try {
      await new Clase().up(qr);
    } catch (e) {
      error = e && e.message ? e.message : String(e);
    }
    resultado.push({
      archivo: `src/database/migrations/${archivo}`,
      clase: Clase.name,
      timestamp: (/^(\d+)-/.exec(archivo) || [])[1],
      sentencias,
      error,
    });
  }
  return resultado;
}

module.exports = { capturarMigraciones };
