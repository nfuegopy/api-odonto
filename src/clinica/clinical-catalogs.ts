/**
 * OD-006 V5/V6 — Catálogos clínicos iniciales (globales y extensibles: se agregan filas
 * nuevas o se desactivan con `active = 0`; nunca se borran porque los historiales los
 * referencian). Los precios son SUGERIDOS en guaraníes (enteros): cada procedimiento del
 * plan guarda su propio precio, editable por el profesional.
 *
 * La siembra es idempotente: inserta solo los códigos que faltan y no pisa cambios.
 */
import type { EntityManager } from 'typeorm';

export interface FindingTypeSeed {
  code: string;
  name: string;
  applies_to: 'tooth' | 'surface' | 'both';
  category: 'condition' | 'restoration' | 'absence' | 'prosthesis' | 'other';
  color: string;
  is_absence?: boolean;
}

export const DENTAL_FINDING_TYPES_SEED: readonly FindingTypeSeed[] = [
  {
    code: 'caries',
    name: 'Caries',
    applies_to: 'surface',
    category: 'condition',
    color: '#D32F2F',
  },
  {
    code: 'fractura',
    name: 'Fractura',
    applies_to: 'both',
    category: 'condition',
    color: '#F57C00',
  },
  {
    code: 'resto_radicular',
    name: 'Resto radicular',
    applies_to: 'tooth',
    category: 'condition',
    color: '#BF360C',
  },
  {
    code: 'extraccion_indicada',
    name: 'Extracción indicada',
    applies_to: 'tooth',
    category: 'condition',
    color: '#C2185B',
  },
  {
    code: 'movilidad',
    name: 'Movilidad',
    applies_to: 'tooth',
    category: 'condition',
    color: '#8D6E63',
  },
  {
    code: 'restauracion_resina',
    name: 'Restauración de resina',
    applies_to: 'surface',
    category: 'restoration',
    color: '#1976D2',
  },
  {
    code: 'restauracion_amalgama',
    name: 'Restauración de amalgama',
    applies_to: 'surface',
    category: 'restoration',
    color: '#455A64',
  },
  {
    code: 'sellante',
    name: 'Sellante',
    applies_to: 'surface',
    category: 'restoration',
    color: '#00897B',
  },
  {
    code: 'endodoncia',
    name: 'Endodoncia',
    applies_to: 'tooth',
    category: 'restoration',
    color: '#7B1FA2',
  },
  {
    code: 'corona',
    name: 'Corona',
    applies_to: 'tooth',
    category: 'prosthesis',
    color: '#F9A825',
  },
  {
    code: 'implante',
    name: 'Implante',
    applies_to: 'tooth',
    category: 'prosthesis',
    color: '#5D4037',
  },
  {
    code: 'ausente',
    name: 'Pieza ausente',
    applies_to: 'tooth',
    category: 'absence',
    color: '#616161',
    is_absence: true,
  },
  {
    code: 'en_erupcion',
    name: 'En erupción',
    applies_to: 'tooth',
    category: 'other',
    color: '#26A69A',
  },
];

export interface ProcedureSeed {
  code: string;
  name: string;
  requires: 'none' | 'tooth' | 'surface';
  default_price: number;
  result?: string;
}

export const PROCEDURE_CATALOG_SEED: readonly ProcedureSeed[] = [
  {
    code: 'consulta',
    name: 'Consulta y diagnóstico',
    requires: 'none',
    default_price: 150000,
  },
  {
    code: 'profilaxis',
    name: 'Limpieza / profilaxis',
    requires: 'none',
    default_price: 200000,
  },
  {
    code: 'radiografia_periapical',
    name: 'Radiografía periapical',
    requires: 'tooth',
    default_price: 60000,
  },
  {
    code: 'resina',
    name: 'Restauración con resina',
    requires: 'surface',
    default_price: 250000,
    result: 'restauracion_resina',
  },
  {
    code: 'amalgama',
    name: 'Restauración con amalgama',
    requires: 'surface',
    default_price: 200000,
    result: 'restauracion_amalgama',
  },
  {
    code: 'sellante',
    name: 'Sellante de fosas y fisuras',
    requires: 'surface',
    default_price: 120000,
    result: 'sellante',
  },
  {
    code: 'endodoncia_uni',
    name: 'Endodoncia unirradicular',
    requires: 'tooth',
    default_price: 900000,
    result: 'endodoncia',
  },
  {
    code: 'endodoncia_multi',
    name: 'Endodoncia multirradicular',
    requires: 'tooth',
    default_price: 1400000,
    result: 'endodoncia',
  },
  {
    code: 'extraccion',
    name: 'Extracción simple',
    requires: 'tooth',
    default_price: 250000,
    result: 'ausente',
  },
  {
    code: 'corona',
    name: 'Corona',
    requires: 'tooth',
    default_price: 1800000,
    result: 'corona',
  },
  {
    code: 'implante',
    name: 'Implante',
    requires: 'tooth',
    default_price: 5000000,
    result: 'implante',
  },
  {
    code: 'blanqueamiento',
    name: 'Blanqueamiento',
    requires: 'none',
    default_price: 1200000,
  },
];

/** Inserta los códigos faltantes; devuelve cuántas filas nuevas agregó en cada catálogo. */
export async function seedClinicalCatalogs(m: Pick<EntityManager, 'query'>) {
  let findings = 0;
  let procedures = 0;
  for (const [i, f] of DENTAL_FINDING_TYPES_SEED.entries()) {
    const r = await m.query<{ affectedRows: number }>(
      'INSERT IGNORE INTO dental_finding_types (code, name, applies_to, category, color, is_absence, active, sort_order) VALUES (?, ?, ?, ?, ?, ?, 1, ?)',
      [
        f.code,
        f.name,
        f.applies_to,
        f.category,
        f.color,
        f.is_absence ? 1 : 0,
        (i + 1) * 10,
      ],
    );
    findings += r.affectedRows;
  }
  for (const [i, p] of PROCEDURE_CATALOG_SEED.entries()) {
    const r = await m.query<{ affectedRows: number }>(
      'INSERT IGNORE INTO procedure_catalog (code, name, requires, default_price, result_finding_type_id, active, sort_order) ' +
        'VALUES (?, ?, ?, ?, (SELECT id FROM dental_finding_types WHERE code = ?), 1, ?)',
      [
        p.code,
        p.name,
        p.requires,
        p.default_price,
        p.result ?? null,
        (i + 1) * 10,
      ],
    );
    procedures += r.affectedRows;
  }
  return { findings, procedures };
}
