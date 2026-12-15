import type { DataSource } from 'typeorm';
import {
  ClinicAccessService,
  type ActiveClinicMembership,
} from './clinic-access.service';

/**
 * C4 — Equivalencia de la agregación: el servicio nuevo (1 consulta UNION ALL) debe
 * producir EXACTAMENTE lo mismo que el algoritmo anterior (2 consultas) para las mismas
 * filas. La equivalencia del SQL contra una base real está en
 * clinic-access.c4-equivalence.mysql.spec.ts (OD_C4_EQUIV=1).
 */

type RoleRow = {
  membership_id: number | string;
  clinic_id: number | string;
  clinic_name: string;
  clinic_code: string | null;
  role_code: string;
  role_name: string;
};
type PermRow = { clinic_id: number | string; code: string };

/** Algoritmo ANTERIOR (3bb6c3f), copiado literal: referencia de la prueba. */
function legacy(
  roleRows: RoleRow[],
  permRows: PermRow[],
): ActiveClinicMembership[] {
  const byClinic = new Map<number, ActiveClinicMembership>();
  for (const row of roleRows) {
    const id = Number(row.clinic_id);
    let entry = byClinic.get(id);
    if (!entry) {
      entry = {
        membership_id: Number(row.membership_id),
        clinic: { id, name: row.clinic_name, code: row.clinic_code ?? null },
        roles: [],
        permissions: [],
      };
      byClinic.set(id, entry);
    }
    if (!entry.roles.some((r) => r.code === row.role_code))
      entry.roles.push({ code: row.role_code, name: row.role_name });
  }
  // Antes, sin roles no se consultaban permisos.
  for (const row of roleRows.length ? permRows : []) {
    const entry = byClinic.get(Number(row.clinic_id));
    if (entry && !entry.permissions.includes(row.code))
      entry.permissions.push(row.code);
  }
  return [...byClinic.values()];
}

/** Filas tal como las devuelve ACCESS_SQL: roles primero, luego permisos. */
const unionRows = (roles: RoleRow[], perms: PermRow[]) => [
  ...roles.map((r) => ({ kind: 'role', ...r, perm_code: null })),
  ...perms.map((p) => ({
    kind: 'perm',
    clinic_id: p.clinic_id,
    perm_code: p.code,
  })),
];

const role = (
  clinic: number,
  name: string,
  code: string,
  membership = 100 + clinic,
): RoleRow => ({
  membership_id: String(membership),
  clinic_id: String(clinic),
  clinic_name: name,
  clinic_code: clinic % 2 ? null : `C${clinic}`,
  role_code: code,
  role_name: code.toUpperCase(),
});
const perm = (clinic: number, code: string): PermRow => ({
  clinic_id: clinic,
  code,
});

const CASES: Array<[string, RoleRow[], PermRow[]]> = [
  ['sin membresías', [], []],
  [
    'permisos sin roles (imposible por FK, igual se ignoran)',
    [],
    [perm(11, 'a')],
  ],
  [
    'un rol con permisos',
    [role(11, 'Mia', 'dentist')],
    [perm(11, 'a'), perm(11, 'b')],
  ],
  ['rol activo sin permisos', [role(11, 'Mia', 'reception')], []],
  [
    'varios roles: permisos repetidos se deduplican en orden',
    [role(11, 'Mia', 'clinic_admin'), role(11, 'Mia', 'dentist')],
    [perm(11, 'a'), perm(11, 'a'), perm(11, 'b'), perm(11, 'c')],
  ],
  [
    'filas de rol duplicadas (varias asignaciones) se deduplican',
    [role(11, 'Mia', 'dentist'), role(11, 'Mia', 'dentist')],
    [perm(11, 'a')],
  ],
  [
    'varias clínicas: permisos aislados por clínica',
    [
      role(12, 'Alfa', 'dentist'),
      role(11, 'Mia', 'clinic_admin'),
      role(13, 'Zeta', 'reception'),
    ],
    [perm(11, 'a'), perm(12, 'a'), perm(11, 'b'), perm(13, 'c'), perm(12, 'd')],
  ],
  [
    'permisos de una clínica sin roles en el resultado se ignoran',
    [role(11, 'Mia', 'dentist')],
    [perm(11, 'a'), perm(99, 'z')],
  ],
  [
    'ids como texto o número (driver) dan el mismo resultado',
    [{ ...role(11, 'Mia', 'dentist'), clinic_id: 11, membership_id: 111 }],
    [{ clinic_id: '11', code: 'a' }],
  ],
];

describe('C4 — equivalencia con el algoritmo de 2 consultas', () => {
  const query = jest.fn<Promise<unknown>, [string, unknown[]]>();
  const service = new ClinicAccessService({ query } as unknown as DataSource);

  beforeEach(() => query.mockReset());

  it.each(CASES)('%s', async (_name, roles, perms) => {
    query.mockResolvedValueOnce(unionRows(roles, perms));
    const nuevo = await service.activeMemberships(4);
    expect(nuevo).toEqual(legacy(roles, perms));
    expect(query).toHaveBeenCalledTimes(1);
  });

  it.each(CASES)('resolve(): %s', async (_name, roles, perms) => {
    const clinic = 11;
    const scopedRoles = roles.filter((r) => Number(r.clinic_id) === clinic);
    const scopedPerms = perms.filter((p) => Number(p.clinic_id) === clinic);
    query.mockResolvedValueOnce(unionRows(scopedRoles, scopedPerms));
    const ctx = await service.resolve(4, clinic);
    const [m] = legacy(scopedRoles, scopedPerms);
    expect(ctx).toEqual(
      m
        ? {
            clinic_id: m.clinic.id,
            clinic_name: m.clinic.name,
            membership_id: m.membership_id,
            roles: m.roles.map((r) => r.code),
            role_names: m.roles.map((r) => r.name),
            permissions: m.permissions,
          }
        : null,
    );
  });
});
