import { existsSync, readdirSync } from 'fs';
import { resolve } from 'path';
import { DataSource, getMetadataArgsStorage, type QueryRunner } from 'typeorm';
import {
  BASELINE_REGISTRY_STATUS,
  EXPECTED_BASELINE_ENTITIES,
  EXPECTED_BASELINE_MIGRATIONS,
  getExecutableBaselineRegistry,
} from '../baseline.registry';
import {
  CLINIC_EMPLOYEES_CREATE_SQL,
  CLINIC_MEMBERSHIP_ROLES_CREATE_SQL,
  CLINIC_MEMBERSHIPS_CREATE_SQL,
  MEMBERSHIPS_AND_EMPLOYEES_CREATE_ORDER,
  MEMBERSHIPS_AND_EMPLOYEES_DROP_ORDER,
  MEMBERSHIPS_AND_EMPLOYEES_EMPTY_PREFLIGHTS,
  MEMBERSHIPS_DEPENDENCIES,
  MEMBERSHIPS_DEPENDENCIES_PREFLIGHT_SQL,
  MEMBERSHIPS_TABLES_EXIST_PREFLIGHT_SQL,
  MembershipsAndEmployees1800000000006,
} from '../migrations/1800000000006-MembershipsAndEmployees';
import {
  CLINIC_ROLES_CREATE_SQL,
  CLINICS_CREATE_SQL,
} from '../migrations/1800000000005-ClinicsAndRoles';
import {
  CLINIC_MEMBERSHIP_STATUSES,
  ClinicMembership,
} from '../../organizacion/entities/clinic-membership.entity';
import {
  CLINIC_MEMBERSHIP_ROLE_STATUSES,
  ClinicMembershipRole,
} from '../../organizacion/entities/clinic-membership-role.entity';
import {
  CLINIC_EMPLOYEE_STATUSES,
  ClinicEmployee,
} from '../../organizacion/entities/clinic-employee.entity';
import { Clinic } from '../../organizacion/entities/clinic.entity';
import { ClinicRole } from '../../organizacion/entities/clinic-role.entity';
import { ClinicPermission } from '../../organizacion/entities/clinic-permission.entity';
import { ClinicRolePermission } from '../../organizacion/entities/clinic-role-permission.entity';
import { PlatformRole } from '../../identidad/entities/platform-role.entity';
import { UserPlatformRole } from '../../identidad/entities/user-platform-role.entity';
import { Usuario } from '../../gestion/usuarios/entities/usuario.entity';

const API_ROOT = resolve(__dirname, '../../..');
const ALL_DDL = MEMBERSHIPS_AND_EMPLOYEES_CREATE_ORDER.join('\n');
const ENTITIES = [ClinicMembership, ClinicMembershipRole, ClinicEmployee];
const TABLES = [
  'clinic_memberships',
  'clinic_membership_roles',
  'clinic_employees',
];

// ---------------------------------------------------------------------------
// Parser mínimo del DDL propio (formato fijo de las migraciones del baseline).
// ---------------------------------------------------------------------------
interface ParsedFk {
  name: string;
  columns: string[];
  refTable: string;
  refColumns: string[];
  onDelete: string;
  onUpdate: string;
}
interface ParsedTable {
  table: string;
  columns: Map<string, string>;
  primaryKey: string[];
  keys: Array<{ name: string; unique: boolean; columns: string[] }>;
  fks: ParsedFk[];
  checks: Array<{ name: string; expression: string }>;
}

const cols = (list: string) =>
  list.split(',').map((c) => c.trim().replace(/`/g, ''));

function parseTable(sql: string): ParsedTable {
  const lines = sql.split('\n').map((l) => l.trim().replace(/,$/, ''));
  const table = /^CREATE TABLE `([a-z_]+)` \($/.exec(lines[0])![1];
  const parsed: ParsedTable = {
    table,
    columns: new Map(),
    primaryKey: [],
    keys: [],
    fks: [],
    checks: [],
  };
  for (const line of lines.slice(1, -1)) {
    let m: RegExpExecArray | null;
    if ((m = /^`([a-z_]+)` (.+)$/.exec(line))) {
      parsed.columns.set(m[1], m[2]);
    } else if ((m = /^PRIMARY KEY \(([^)]+)\)$/.exec(line))) {
      parsed.primaryKey = cols(m[1]);
    } else if ((m = /^(UNIQUE )?KEY `([a-z_]+)` \(([^)]+)\)$/.exec(line))) {
      parsed.keys.push({ name: m[2], unique: !!m[1], columns: cols(m[3]) });
    } else if (
      (m =
        /^CONSTRAINT `([a-z_]+)` FOREIGN KEY \(([^)]+)\) REFERENCES `([a-z_]+)` \(([^)]+)\) ON DELETE ([A-Z ]+?) ON UPDATE ([A-Z ]+)$/.exec(
          line,
        ))
    ) {
      parsed.fks.push({
        name: m[1],
        columns: cols(m[2]),
        refTable: m[3],
        refColumns: cols(m[4]),
        onDelete: m[5],
        onUpdate: m[6],
      });
    } else if ((m = /^CONSTRAINT `([a-z_]+)` CHECK \((.*)\)$/.exec(line))) {
      parsed.checks.push({ name: m[1], expression: m[2] });
    } else {
      throw new Error(`línea DDL no reconocida: ${line}`);
    }
  }
  return parsed;
}

const PARSED = Object.fromEntries(
  [
    ...MEMBERSHIPS_AND_EMPLOYEES_CREATE_ORDER,
    CLINICS_CREATE_SQL,
    CLINIC_ROLES_CREATE_SQL,
  ].map((sql) => {
    const p = parseTable(sql);
    return [p.table, p];
  }),
) as Record<string, ParsedTable>;

const isPrefix = (prefix: string[], of: string[]) =>
  prefix.length <= of.length && prefix.every((c, i) => of[i] === c);

const fkSignature = (fk: ParsedFk) =>
  `${fk.name}:${fk.columns.join(',')}->${fk.refTable}(${fk.refColumns.join(',')}) ${fk.onDelete}/${fk.onUpdate}`;

/** QueryRunner simulado: responde a los preflight con valores configurables. */
function createRunner(responses: Record<string, unknown> = {}): {
  runner: QueryRunner;
  queries: string[];
} {
  const queries: string[] = [];
  const runner = {
    query: jest.fn((sql: string) => {
      queries.push(sql);
      return Promise.resolve(
        Object.prototype.hasOwnProperty.call(responses, sql)
          ? responses[sql]
          : undefined,
      );
    }),
  } as unknown as QueryRunner;
  return { runner, queries };
}

const upReady = () => ({
  [MEMBERSHIPS_TABLES_EXIST_PREFLIGHT_SQL]: [{ total: 0 }],
  [MEMBERSHIPS_DEPENDENCIES_PREFLIGHT_SQL]: [{ total: '3' }],
});

const allEmpty = () =>
  Object.fromEntries(
    MEMBERSHIPS_AND_EMPLOYEES_EMPTY_PREFLIGHTS.map((sql) => [
      sql,
      [{ total: 0 }],
    ]),
  );

const tablesOf = (sql: string, verb: 'CREATE TABLE' | 'DROP TABLE') =>
  [...sql.matchAll(new RegExp(`${verb} \`([a-z_]+)\``, 'g'))].map((m) => m[1]);

const statusLine = (sql: string) =>
  sql.split('\n').find((l) => l.includes('`status`') && l.includes('varchar'));

describe('OD-006-G07 — migración 06 MembershipsAndEmployees (offline, QueryRunner simulado)', () => {
  it('nombre, archivo y dependencias [4, 5] coinciden con el manifiesto; registro sigue INCOMPLETE', () => {
    const descriptor = EXPECTED_BASELINE_MIGRATIONS.find((m) => m.order === 6);
    expect(descriptor).toMatchObject({
      className: 'MembershipsAndEmployees1800000000006',
      fileName: '1800000000006-MembershipsAndEmployees.ts',
      modulePath:
        'src/database/migrations/1800000000006-MembershipsAndEmployees.ts',
      dependsOnOrders: [4, 5],
    });
    expect(existsSync(resolve(API_ROOT, descriptor!.modulePath))).toBe(true);
    expect(new MembershipsAndEmployees1800000000006().name).toBe(
      'MembershipsAndEmployees1800000000006',
    );
    expect(BASELINE_REGISTRY_STATUS).toBe('INCOMPLETE');
    expect(() => getExecutableBaselineRegistry()).toThrow(/status=INCOMPLETE/i);
  });

  it('up: preflight de inexistencia, preflight de dependencias y creación en orden', async () => {
    const { runner, queries } = createRunner(upReady());
    await new MembershipsAndEmployees1800000000006().up(runner);
    expect(queries).toEqual([
      MEMBERSHIPS_TABLES_EXIST_PREFLIGHT_SQL,
      MEMBERSHIPS_DEPENDENCIES_PREFLIGHT_SQL,
      CLINIC_MEMBERSHIPS_CREATE_SQL,
      CLINIC_MEMBERSHIP_ROLES_CREATE_SQL,
      CLINIC_EMPLOYEES_CREATE_SQL,
    ]);
    for (const table of TABLES) {
      expect(MEMBERSHIPS_TABLES_EXIST_PREFLIGHT_SQL).toContain(`'${table}'`);
    }
    expect(MEMBERSHIPS_DEPENDENCIES).toEqual([
      'clinics',
      'clinic_roles',
      'usuarios',
    ]);
    for (const dep of MEMBERSHIPS_DEPENDENCIES) {
      expect(MEMBERSHIPS_DEPENDENCIES_PREFLIGHT_SQL).toContain(`'${dep}'`);
    }
    for (const sql of [
      MEMBERSHIPS_TABLES_EXIST_PREFLIGHT_SQL,
      MEMBERSHIPS_DEPENDENCIES_PREFLIGHT_SQL,
    ]) {
      expect(sql).toContain('`table_schema` = DATABASE()');
    }
    // Las dependencias del preflight son exactamente las tablas externas referenciadas.
    const external = new Set(
      Object.values(PARSED)
        .filter((p) => TABLES.includes(p.table))
        .flatMap((p) => p.fks.map((fk) => fk.refTable))
        .filter((t) => !TABLES.includes(t)),
    );
    expect([...external].sort()).toEqual([...MEMBERSHIPS_DEPENDENCIES].sort());
  });

  it.each([
    ['una tabla existe', [{ total: 1 }]],
    ['todas existen', [{ total: '3' }]],
    ['forma inesperada', [{ cuenta: 0 }]],
    ['indefinido', undefined],
  ])('up aborta sin DDL si %s', async (_caso, result) => {
    const { runner, queries } = createRunner({
      ...upReady(),
      [MEMBERSHIPS_TABLES_EXIST_PREFLIGHT_SQL]: result,
    });
    await expect(
      new MembershipsAndEmployees1800000000006().up(runner),
    ).rejects.toThrow(/abortada antes de DDL/);
    expect(queries).toEqual([MEMBERSHIPS_TABLES_EXIST_PREFLIGHT_SQL]);
  });

  it.each([
    ['falta una dependencia', [{ total: 2 }]],
    ['no existe ninguna', [{ total: '0' }]],
    ['forma inesperada', [{}]],
    ['indefinido', undefined],
  ])('up aborta sin DDL si %s', async (_caso, result) => {
    const { runner, queries } = createRunner({
      ...upReady(),
      [MEMBERSHIPS_DEPENDENCIES_PREFLIGHT_SQL]: result,
    });
    await expect(
      new MembershipsAndEmployees1800000000006().up(runner),
    ).rejects.toThrow(/abortada antes de DDL/);
    expect(queries).toEqual([
      MEMBERSHIPS_TABLES_EXIST_PREFLIGHT_SQL,
      MEMBERSHIPS_DEPENDENCIES_PREFLIGHT_SQL,
    ]);
  });

  it('DDL de clinic_memberships: UNIQUE por clínica/usuario, destino compuesto, estados, fechas y authz_version', () => {
    for (const fragment of [
      'CREATE TABLE `clinic_memberships` (',
      '`id` int unsigned NOT NULL AUTO_INCREMENT',
      '`clinic_id` int unsigned NOT NULL,',
      '`user_id` int unsigned NOT NULL,',
      '`status` varchar(20) NOT NULL,',
      '`authz_version` int unsigned NOT NULL DEFAULT 1,',
      '`suspended_at` datetime(6) NULL,',
      '`revoked_at` datetime(6) NULL,',
      'PRIMARY KEY (`id`)',
      'UNIQUE KEY `uq_clinic_memberships_clinic_user` (`clinic_id`, `user_id`)',
      'UNIQUE KEY `uq_clinic_memberships_clinic_id_id` (`clinic_id`, `id`)',
      'KEY `idx_clinic_memberships_user_id_status` (`user_id`, `status`)',
      'CONSTRAINT `fk_clinic_memberships_clinic_id` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT',
      'CONSTRAINT `fk_clinic_memberships_user_id` FOREIGN KEY (`user_id`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT',
      "CONSTRAINT `chk_clinic_memberships_status` CHECK (`status` IN ('active', 'suspended', 'revoked'))",
      "CONSTRAINT `chk_clinic_memberships_status_dates` CHECK ((`status` = 'active' AND `suspended_at` IS NULL AND `revoked_at` IS NULL) OR (`status` = 'suspended' AND `suspended_at` IS NOT NULL AND `revoked_at` IS NULL) OR (`status` = 'revoked' AND `revoked_at` IS NOT NULL))",
      'CONSTRAINT `chk_clinic_memberships_authz_version` CHECK (`authz_version` >= 1)',
      'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
    ]) {
      expect(CLINIC_MEMBERSHIPS_CREATE_SQL).toContain(fragment);
    }
    // Sin rol singular en la membresía (multirrol solo vía la junction).
    expect(CLINIC_MEMBERSHIPS_CREATE_SQL).not.toMatch(
      /clinic_role_id|`role_id`|`rol_id`/,
    );
  });

  it('DDL de clinic_membership_roles: PK compuesta, FK compuesta a la membresía, FK al catálogo clínico y revocación coherente', () => {
    for (const fragment of [
      'CREATE TABLE `clinic_membership_roles` (',
      '`clinic_id` int unsigned NOT NULL,',
      '`membership_id` int unsigned NOT NULL,',
      '`clinic_role_id` int unsigned NOT NULL,',
      '`status` varchar(20) NOT NULL,',
      '`revoked_at` datetime(6) NULL,',
      'PRIMARY KEY (`clinic_id`, `membership_id`, `clinic_role_id`)',
      'KEY `idx_clinic_membership_roles_clinic_role_id` (`clinic_role_id`)',
      'CONSTRAINT `fk_clinic_membership_roles_membership` FOREIGN KEY (`clinic_id`, `membership_id`) REFERENCES `clinic_memberships` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT',
      'CONSTRAINT `fk_clinic_membership_roles_clinic_role_id` FOREIGN KEY (`clinic_role_id`) REFERENCES `clinic_roles` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT',
      "CONSTRAINT `chk_clinic_membership_roles_status` CHECK (`status` IN ('active', 'revoked'))",
      "CONSTRAINT `chk_clinic_membership_roles_revocation` CHECK ((`status` = 'active' AND `revoked_at` IS NULL) OR (`status` = 'revoked' AND `revoked_at` IS NOT NULL))",
    ]) {
      expect(CLINIC_MEMBERSHIP_ROLES_CREATE_SQL).toContain(fragment);
    }
    // Sin id propio, sin version propia (D-G07-4).
    expect(CLINIC_MEMBERSHIP_ROLES_CREATE_SQL).not.toMatch(
      /`id` int|`version`|AUTO_INCREMENT/,
    );
  });

  it('DDL de clinic_employees: clinic_id NOT NULL, membership_id opcional, unicidad por clínica y FK compuesta', () => {
    for (const fragment of [
      'CREATE TABLE `clinic_employees` (',
      '`id` int unsigned NOT NULL AUTO_INCREMENT',
      '`clinic_id` int unsigned NOT NULL,',
      '`membership_id` int unsigned NULL,',
      '`employee_code` varchar(64) NOT NULL,',
      '`display_name` varchar(150) NOT NULL,',
      '`status` varchar(20) NOT NULL,',
      'UNIQUE KEY `uq_clinic_employees_clinic_employee_code` (`clinic_id`, `employee_code`)',
      'UNIQUE KEY `uq_clinic_employees_clinic_membership` (`clinic_id`, `membership_id`)',
      'UNIQUE KEY `uq_clinic_employees_clinic_id_id` (`clinic_id`, `id`)',
      'CONSTRAINT `fk_clinic_employees_clinic_id` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT',
      'CONSTRAINT `fk_clinic_employees_membership` FOREIGN KEY (`clinic_id`, `membership_id`) REFERENCES `clinic_memberships` (`clinic_id`, `id`) ON DELETE RESTRICT ON UPDATE RESTRICT',
      "CONSTRAINT `chk_clinic_employees_status` CHECK (`status` IN ('active', 'inactive'))",
    ]) {
      expect(CLINIC_EMPLOYEES_CREATE_SQL).toContain(fragment);
    }
    // employee_code es único dentro de la clínica, no global.
    expect(
      PARSED.clinic_employees.keys.some(
        (k) =>
          k.unique &&
          k.columns.length === 1 &&
          k.columns[0] === 'employee_code',
      ),
    ).toBe(false);
    // Sin credenciales, rol implícito ni Persona (D-P5).
    expect(CLINIC_EMPLOYEES_CREATE_SQL).not.toMatch(
      /email|password|persona_id|role_id|rol_id/,
    );
  });

  it('los tres estados son NOT NULL SIN DEFAULT (R-L3-15) y con los valores aprobados', () => {
    for (const sql of MEMBERSHIPS_AND_EMPLOYEES_CREATE_ORDER) {
      const line = statusLine(sql);
      expect(line).toMatch(/`status` varchar\(20\) NOT NULL,$/);
      expect(line).not.toMatch(/DEFAULT/i);
    }
    expect(CLINIC_MEMBERSHIP_STATUSES).toEqual([
      'active',
      'suspended',
      'revoked',
    ]);
    expect(CLINIC_MEMBERSHIP_ROLE_STATUSES).toEqual(['active', 'revoked']);
    expect(CLINIC_EMPLOYEE_STATUSES).toEqual(['active', 'inactive']);
  });

  it('aislamiento entre clínicas: FKs compuestas hacia clinic_memberships(clinic_id, id) y nunca por membership_id solo', () => {
    const toMembership = Object.values(PARSED)
      .filter((p) => TABLES.includes(p.table))
      .flatMap((p) =>
        p.fks
          .filter((fk) => fk.refTable === 'clinic_memberships')
          .map((fk) => ({ table: p.table, fk })),
      );
    expect(toMembership.map((x) => x.table).sort()).toEqual([
      'clinic_employees',
      'clinic_membership_roles',
    ]);
    for (const { fk } of toMembership) {
      expect(fk.columns).toEqual(['clinic_id', 'membership_id']);
      expect(fk.refColumns).toEqual(['clinic_id', 'id']);
    }
    // El destino tiene UNIQUE(clinic_id, id).
    expect(
      PARSED.clinic_memberships.keys.find(
        (k) => k.unique && isPrefix(['clinic_id', 'id'], k.columns),
      ),
    ).toMatchObject({ name: 'uq_clinic_memberships_clinic_id_id' });
    // clinic_id NOT NULL en las tablas dependientes; membership_id opcional solo en empleados.
    expect(PARSED.clinic_employees.columns.get('clinic_id')).toBe(
      'int unsigned NOT NULL',
    );
    expect(PARSED.clinic_membership_roles.columns.get('clinic_id')).toBe(
      'int unsigned NOT NULL',
    );
    expect(PARSED.clinic_employees.columns.get('membership_id')).toBe(
      'int unsigned NULL',
    );
    // Membresía única por clínica y usuario.
    expect(
      PARSED.clinic_memberships.keys.find(
        (k) => k.unique && k.columns.join() === 'clinic_id,user_id',
      ),
    ).toBeDefined();
  });

  it('multirrol: varios roles por membresía, uno por rol; una membresía como máximo por empleado', () => {
    const roles = PARSED.clinic_membership_roles;
    expect(roles.primaryKey).toEqual([
      'clinic_id',
      'membership_id',
      'clinic_role_id',
    ]);
    // No hay unicidad que limite la membresía a un único rol.
    const limitsToOneRole = [
      { columns: roles.primaryKey, unique: true },
      ...roles.keys,
    ].some(
      (k) =>
        k.unique &&
        !k.columns.includes('clinic_role_id') &&
        k.columns.includes('membership_id'),
    );
    expect(limitsToOneRole).toBe(false);
    expect(
      PARSED.clinic_employees.keys.find(
        (k) => k.unique && k.columns.join() === 'clinic_id,membership_id',
      ),
    ).toBeDefined();
  });

  it('índices compatibles: cada FK está cubierta en origen y referencia un PK/UNIQUE exacto en destino, con tipos int unsigned', () => {
    for (const table of TABLES) {
      const p = PARSED[table];
      const sourceKeys = [p.primaryKey, ...p.keys.map((k) => k.columns)];
      for (const fk of p.fks) {
        expect({
          fk: fk.name,
          cubierta: sourceKeys.some((k) => isPrefix(fk.columns, k)),
        }).toEqual({ fk: fk.name, cubierta: true });
        for (const c of fk.columns) {
          expect(p.columns.get(c)).toMatch(/^int unsigned /);
        }
        if (fk.refTable === 'usuarios') {
          // usuarios no se crea en esta migración: se valida contra la entidad (sin cambios).
          expect(fk.refColumns).toEqual(['id']);
          const id = getMetadataArgsStorage().columns.find(
            (c) => c.target === Usuario && c.propertyName === 'id',
          );
          expect(id?.options).toMatchObject({ type: 'int', unsigned: true });
          continue;
        }
        const ref = PARSED[fk.refTable];
        expect(ref).toBeDefined();
        const refKeys = [
          ref.primaryKey,
          ...ref.keys.filter((k) => k.unique).map((k) => k.columns),
        ];
        expect({
          fk: fk.name,
          destinoUnico: refKeys.some((k) => k.join() === fk.refColumns.join()),
        }).toEqual({ fk: fk.name, destinoUnico: true });
        for (const c of fk.refColumns) {
          expect(ref.columns.get(c)).toMatch(/^int unsigned /);
        }
      }
    }
  });

  it('sin DML ni seeds; sin cascadas; CHECK deterministas y NULL-safe; CURRENT_TIMESTAMP solo en timestamps', () => {
    expect(ALL_DDL).not.toMatch(
      /\bINSERT\s+INTO\b|\bUPDATE\s+`[a-z_]+`\s+SET\b|\bDELETE\s+FROM\b|\bREPLACE\s+INTO\b|FOREIGN_KEY_CHECKS/i,
    );
    expect(ALL_DDL).not.toMatch(/CASCADE|SET NULL|NO ACTION/i);
    expect(ALL_DDL).not.toMatch(/clinic_admin|dentist|staff_future/);
    const checks = Object.values(PARSED)
      .filter((p) => TABLES.includes(p.table))
      .flatMap((p) => p.checks);
    expect(checks).toHaveLength(6);
    for (const { expression } of checks) {
      expect(expression).not.toMatch(
        /NOW\(|CURRENT_TIMESTAMP|UTC_TIMESTAMP|SELECT/i,
      );
      // Las columnas nullable solo aparecen con IS [NOT] NULL (sin comparaciones que den UNKNOWN).
      expect(expression).not.toMatch(
        /`(suspended_at|revoked_at|membership_id)` *(=|<|>|!=|IN)/,
      );
    }
    for (const line of ALL_DDL.split('\n').filter((l) =>
      l.includes('CURRENT_TIMESTAMP'),
    )) {
      expect(line).toMatch(
        /^ {2}`(created_at|updated_at)` datetime\(6\) NOT NULL DEFAULT CURRENT_TIMESTAMP\(6\)/,
      );
    }
    for (const table of TABLES) {
      expect(PARSED[table].columns.get('created_at')).toBe(
        'datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)',
      );
      expect(PARSED[table].columns.get('updated_at')).toBe(
        'datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)',
      );
    }
    expect(ALL_DDL.match(/CREATE TABLE/g)).toHaveLength(3);
    // Solo pueden existir los seeds aprobados en G11; ninguna migración siembra datos.
    const seedsDir = resolve(API_ROOT, 'src/database/seeds');
    if (existsSync(seedsDir)) {
      expect(readdirSync(seedsDir).sort()).toEqual([
        'data',
        'roles.seed.ts',
        'run-clinical-seeds.spec.ts',
        'run-clinical-seeds.ts',
        'run-geo-seeds.spec.ts',
        'run-geo-seeds.ts',
        'run-seeds.ts',
      ]);
    }
  });

  it('sin acceso clínico desde roles de plataforma: solo referencias a clinics, clinic_roles, usuarios y la propia membresía', () => {
    const referenced = [...ALL_DDL.matchAll(/REFERENCES `([a-z_]+)`/g)].map(
      (m) => m[1],
    );
    expect([...new Set(referenced)].sort()).toEqual([
      'clinic_memberships',
      'clinic_roles',
      'clinics',
      'usuarios',
    ]);
    expect(ALL_DDL).not.toMatch(
      /platform_roles|user_platform_roles|platform_role|REFERENCES `roles`/,
    );
  });

  it('down: preflight de vacío de las 3 tablas y DROP en orden inverso', async () => {
    const { runner, queries } = createRunner(allEmpty());
    await new MembershipsAndEmployees1800000000006().down(runner);
    expect(queries).toEqual([
      ...MEMBERSHIPS_AND_EMPLOYEES_EMPTY_PREFLIGHTS,
      ...MEMBERSHIPS_AND_EMPLOYEES_DROP_ORDER,
    ]);
  });

  it.each(
    MEMBERSHIPS_AND_EMPLOYEES_EMPTY_PREFLIGHTS.map((sql, i) => [
      TABLES[2 - i],
      sql,
    ]),
  )('down aborta sin DDL si %s tiene filas', async (_tabla, sql) => {
    const { runner, queries } = createRunner({
      ...allEmpty(),
      [sql]: [{ total: 1 }],
    });
    await expect(
      new MembershipsAndEmployees1800000000006().down(runner),
    ).rejects.toThrow(/abortada antes de DDL/);
    expect(queries.some((q) => q.startsWith('DROP'))).toBe(false);
  });

  it('down aborta sin DDL ante preflight ilegible', async () => {
    const { runner, queries } = createRunner({
      ...allEmpty(),
      [MEMBERSHIPS_AND_EMPLOYEES_EMPTY_PREFLIGHTS[1]]: [{ total: 'x' }],
    });
    await expect(
      new MembershipsAndEmployees1800000000006().down(runner),
    ).rejects.toThrow(/abortada antes de DDL/);
    expect(queries.some((q) => q.startsWith('DROP'))).toBe(false);
  });

  it('reversibilidad estructural: down elimina exactamente lo que up crea, en orden inverso', () => {
    const created = tablesOf(ALL_DDL, 'CREATE TABLE');
    const dropped = tablesOf(
      MEMBERSHIPS_AND_EMPLOYEES_DROP_ORDER.join('\n'),
      'DROP TABLE',
    );
    expect(created).toEqual(TABLES);
    expect(dropped).toEqual([...created].reverse());
    // Ninguna tabla se crea antes que la tabla a la que referencia.
    for (const table of TABLES) {
      for (const fk of PARSED[table].fks.filter((f) =>
        TABLES.includes(f.refTable),
      )) {
        expect(created.indexOf(fk.refTable)).toBeLessThan(
          created.indexOf(table),
        );
      }
    }
  });
});

describe('OD-006-G07 — metadata de entidades (sin conexión)', () => {
  const storage = getMetadataArgsStorage();
  const column = (target: unknown, prop: string) => {
    const found = storage.columns.find(
      (c) => c.target === target && c.propertyName === prop,
    );
    if (!found) throw new Error(`columna ${prop} ausente`);
    return found.options;
  };
  const tableName = (target: unknown) =>
    storage.tables.find((t) => t.target === target)?.name;
  const relationTargets = (target: unknown) =>
    storage.relations
      .filter((r) => r.target === target)
      .map((r) => tableName((r.type as () => unknown)()));

  it('tablas, PK simples autoincrementales y PK compuesta int unsigned sin generación', () => {
    expect(ENTITIES.map(tableName)).toEqual(TABLES);
    for (const target of [ClinicMembership, ClinicEmployee]) {
      expect(column(target, 'id')).toMatchObject({
        type: 'int',
        unsigned: true,
      });
      expect(
        storage.generations.find(
          (g) => g.target === target && g.propertyName === 'id',
        )?.strategy,
      ).toBe('increment');
    }
    for (const prop of ['clinic_id', 'membership_id', 'clinic_role_id']) {
      expect(column(ClinicMembershipRole, prop)).toMatchObject({
        type: 'int',
        unsigned: true,
        primary: true,
      });
    }
    expect(
      storage.generations.some((g) => g.target === ClinicMembershipRole),
    ).toBe(false);
  });

  it('estados sin default en la metadata; authz_version con default 1; fechas de estado opcionales', () => {
    for (const target of ENTITIES) {
      expect(column(target, 'status')).toMatchObject({
        type: 'varchar',
        length: 20,
        nullable: false,
      });
      expect(column(target, 'status').default).toBeUndefined();
    }
    expect(column(ClinicMembership, 'authz_version')).toMatchObject({
      type: 'int',
      unsigned: true,
      nullable: false,
      default: 1,
    });
    for (const [target, prop] of [
      [ClinicMembership, 'suspended_at'],
      [ClinicMembership, 'revoked_at'],
      [ClinicMembershipRole, 'revoked_at'],
    ] as const) {
      expect(column(target, prop)).toMatchObject({
        type: 'datetime',
        precision: 6,
        nullable: true,
      });
    }
  });

  it('empleado: clinic_id NOT NULL, membership_id opcional, código y nombre provisional', () => {
    expect(column(ClinicEmployee, 'clinic_id')).toMatchObject({
      type: 'int',
      unsigned: true,
      nullable: false,
    });
    expect(column(ClinicEmployee, 'membership_id')).toMatchObject({
      type: 'int',
      unsigned: true,
      nullable: true,
    });
    expect(column(ClinicEmployee, 'employee_code')).toMatchObject({
      type: 'varchar',
      length: 64,
      nullable: false,
    });
    expect(column(ClinicEmployee, 'display_name')).toMatchObject({
      type: 'varchar',
      length: 150,
      nullable: false,
    });
  });

  it('índices de la metadata con los mismos nombres, columnas y unicidad que el DDL (más la migración 15 en clinic_employees)', () => {
    const mig15Keys = [
      {
        name: 'uq_clinic_employees_clinic_persona',
        unique: true,
        columns: ['clinic_id', 'persona_id'],
      },
    ];
    for (const target of ENTITIES) {
      const table = tableName(target)!;
      const fromEntity = storage.indices
        .filter((i) => i.target === target)
        .map((i) => ({
          name: i.name,
          unique: !!i.unique,
          columns: i.columns as string[],
        }))
        .sort((a, b) => a.name!.localeCompare(b.name!));
      const extra = table === 'clinic_employees' ? mig15Keys : [];
      const fromDdl = [...PARSED[table].keys, ...extra].sort((a, b) =>
        a.name.localeCompare(b.name),
      );
      expect(fromEntity).toEqual(fromDdl);
    }
  });

  it('relaciones: many-to-one RESTRICT con los nombres de FK del DDL; la membresía del empleado es opcional', () => {
    for (const [target, prop, related, nullable, joins, fkName] of [
      [
        ClinicMembership,
        'clinic',
        Clinic,
        false,
        ['clinic_id'],
        'fk_clinic_memberships_clinic_id',
      ],
      [
        ClinicMembership,
        'user',
        Usuario,
        false,
        ['user_id'],
        'fk_clinic_memberships_user_id',
      ],
      [
        ClinicMembershipRole,
        'membership',
        ClinicMembership,
        false,
        ['clinic_id', 'membership_id'],
        'fk_clinic_membership_roles_membership',
      ],
      [
        ClinicMembershipRole,
        'role',
        ClinicRole,
        false,
        ['clinic_role_id'],
        'fk_clinic_membership_roles_clinic_role_id',
      ],
      [
        ClinicEmployee,
        'clinic',
        Clinic,
        false,
        ['clinic_id'],
        'fk_clinic_employees_clinic_id',
      ],
      [
        ClinicEmployee,
        'membership',
        ClinicMembership,
        true,
        ['clinic_id', 'membership_id'],
        'fk_clinic_employees_membership',
      ],
    ] as const) {
      const relation = storage.relations.find(
        (r) => r.target === target && r.propertyName === prop,
      );
      expect(relation?.relationType).toBe('many-to-one');
      expect(relation?.options).toMatchObject({
        nullable,
        onDelete: 'RESTRICT',
        onUpdate: 'RESTRICT',
      });
      expect((relation?.type as () => unknown)()).toBe(related);
      const joinColumns = storage.joinColumns.filter(
        (j) => j.target === target && j.propertyName === prop,
      );
      expect(joinColumns.map((j) => j.name)).toEqual(joins);
      expect(joinColumns[0].foreignKeyConstraintName).toBe(fkName);
    }
  });

  it('CHECK de las entidades idénticos (nombre y expresión) a los del DDL', () => {
    for (const target of ENTITIES) {
      const fromEntity = storage.checks
        .filter((c) => c.target === target)
        .map((c) => ({ name: c.name, expression: c.expression }))
        .sort((a, b) => a.name!.localeCompare(b.name!));
      const fromDdl = [...PARSED[tableName(target)!].checks].sort((a, b) =>
        a.name.localeCompare(b.name),
      );
      expect(fromEntity).toEqual(fromDdl);
    }
  });

  it('sin relaciones hacia el ámbito de plataforma; G05, G06 y Usuario sin relaciones nuevas', () => {
    const g07Targets = ENTITIES.flatMap(relationTargets);
    expect([...new Set(g07Targets)].sort()).toEqual([
      'clinic_memberships',
      'clinic_roles',
      'clinics',
      'usuarios',
    ]);
    for (const target of ENTITIES) {
      expect(
        storage.columns.some(
          (c) =>
            c.target === target &&
            /platform|^rol_id$|^role_id$/.test(c.propertyName),
        ),
      ).toBe(false);
    }
    // G06: catálogos y clínica sin relaciones; la asignación solo hacia sus catálogos.
    for (const target of [Clinic, ClinicRole, ClinicPermission]) {
      expect(relationTargets(target)).toEqual([]);
    }
    expect(relationTargets(ClinicRolePermission).sort()).toEqual([
      'clinic_permissions',
      'clinic_roles',
    ]);
    // G05 sin relaciones hacia tablas clínicas.
    for (const target of [PlatformRole, UserPlatformRole]) {
      expect(relationTargets(target).some((t) => /^clinic/.test(t ?? ''))).toBe(
        false,
      );
    }
    // Usuario: solo sus relaciones legacy (persona y rol global), nada de G07.
    expect(
      storage.relations
        .filter((r) => r.target === Usuario)
        .map((r) => r.propertyName)
        .sort(),
    ).toEqual(['persona', 'rol']);
  });

  it('coherencia con los descriptores del manifiesto M1 (registro sin modificar)', () => {
    const expectedExports = [
      'ClinicMembership',
      'ClinicMembershipRole',
      'ClinicEmployee',
    ];
    TABLES.forEach((table, i) => {
      const d = EXPECTED_BASELINE_ENTITIES.find((e) => e.tableName === table);
      expect(d).toBeDefined();
      expect(d!.exportName).toBe(expectedExports[i]);
      expect(existsSync(resolve(API_ROOT, d!.modulePath))).toBe(true);
      expect(d!.implementationStatus).toBe('PENDING_NEW_ENTITY');
      // Cada FK del manifiesto existe en el DDL (más la FK compuesta de la migración 15 en clinic_employees).
      const expectedFks =
        table === 'clinic_employees'
          ? [
              ...PARSED[table].fks,
              {
                name: 'fk_clinic_employees_persona',
                columns: ['clinic_id', 'persona_id'],
                refTable: 'clinic_personas',
                refColumns: ['clinic_id', 'id'],
                onDelete: 'RESTRICT',
                onUpdate: 'RESTRICT',
              },
            ]
          : PARSED[table].fks;
      for (const fk of d!.foreignKeys) {
        expect(
          expectedFks.some(
            (p) =>
              p.columns.join() === fk.columns.join() &&
              p.refTable === fk.referencedTable &&
              p.refColumns.join() === fk.referencedColumns.join() &&
              p.onDelete === fk.onDelete &&
              p.onUpdate === fk.onUpdate,
          ),
        ).toBe(true);
      }
      expect(expectedFks).toHaveLength(d!.foreignKeys.length);
    });
    const memberships = EXPECTED_BASELINE_ENTITIES.find(
      (e) => e.tableName === 'clinic_memberships',
    )!;
    expect(memberships.uniqueAndCheckInvariants).toEqual(
      expect.arrayContaining([
        'UNIQUE(clinic_id,user_id)',
        'UNIQUE(clinic_id,id)',
      ]),
    );
    const roles = EXPECTED_BASELINE_ENTITIES.find(
      (e) => e.tableName === 'clinic_membership_roles',
    )!;
    expect(roles.primaryKey).toEqual({
      columns: ['clinic_id', 'membership_id', 'clinic_role_id'],
      dbType: 'int unsigned',
      composite: true,
    });
    expect(PARSED.clinic_membership_roles.primaryKey).toEqual(
      roles.primaryKey.columns,
    );
    const employees = EXPECTED_BASELINE_ENTITIES.find(
      (e) => e.tableName === 'clinic_employees',
    )!;
    expect(employees.uniqueAndCheckInvariants).toEqual(
      expect.arrayContaining([
        'UNIQUE(clinic_id,employee_code)',
        'UNIQUE(clinic_id,membership_id)',
        'UNIQUE(clinic_id,id)',
      ]),
    );
  });
});

describe('OD-006-G07 — metadata real construida por TypeORM sin conexión', () => {
  /** Entidades G07 más todas las alcanzables por relaciones (Usuario, Persona, etc.). */
  function entityClosure(roots: unknown[]): unknown[] {
    const storage = getMetadataArgsStorage();
    const seen = new Set<unknown>(roots);
    const queue = [...roots];
    while (queue.length) {
      const current = queue.pop();
      for (const r of storage.relations.filter((x) => x.target === current)) {
        const type = (r.type as () => unknown)();
        if (!seen.has(type)) {
          seen.add(type);
          queue.push(type);
        }
      }
    }
    return [...seen];
  }

  let ds: DataSource;

  beforeAll(async () => {
    ds = new DataSource({
      type: 'mysql',
      database: 'sin_conexion_validacion_offline',
      entities: entityClosure(ENTITIES) as never,
    });
    // buildMetadatas() es protected en TypeORM; se invoca solo en esta prueba offline
    // para construir y validar la metadata real sin abrir conexiones (patrón X1 de G06).
    await (
      ds as unknown as { buildMetadatas(): Promise<void> }
    ).buildMetadatas();
  });

  it('no se abre ninguna conexión', () => {
    expect(ds.isInitialized).toBe(false);
  });

  it.each(TABLES.map((t, i) => [t, ENTITIES[i]]))(
    '%s: columnas (orden, tipo unsigned y nulabilidad), PK, índices, FKs y CHECK idénticos al DDL',
    (table, target) => {
      const meta = ds.getMetadata(target as never);
      const ddl = PARSED[table];
      expect(meta.tableName).toBe(table);
      const expectedColumns = [...ddl.columns.keys()];
      if (table === 'clinic_employees') {
        expectedColumns.splice(2, 0, 'persona_id');
      }
      expect(meta.columns.map((c) => c.databaseName)).toEqual(expectedColumns);
      for (const c of meta.columns) {
        if (table === 'clinic_employees' && c.databaseName === 'persona_id') {
          expect({ col: c.databaseName, nullable: c.isNullable }).toEqual({
            col: 'persona_id',
            nullable: true,
          });
          expect({ col: c.databaseName, unsigned: c.unsigned }).toEqual({
            col: 'persona_id',
            unsigned: true,
          });
          continue;
        }
        const def = ddl.columns.get(c.databaseName)!;
        expect({ col: c.databaseName, nullable: c.isNullable }).toEqual({
          col: c.databaseName,
          nullable: / NULL(,| |$)/.test(def) && !/NOT NULL/.test(def),
        });
        if (/^int unsigned/.test(def)) {
          expect({ col: c.databaseName, unsigned: c.unsigned }).toEqual({
            col: c.databaseName,
            unsigned: true,
          });
        }
      }
      expect(meta.primaryColumns.map((c) => c.databaseName)).toEqual(
        ddl.primaryKey,
      );
      const expectedKeys =
        table === 'clinic_employees'
          ? [
              ...ddl.keys,
              {
                name: 'uq_clinic_employees_clinic_persona',
                unique: true,
                columns: ['clinic_id', 'persona_id'],
              },
            ]
          : [...ddl.keys];
      expect(
        meta.indices
          .map((i) => ({
            name: i.name,
            unique: i.isUnique,
            columns: i.columns.map((c) => c.databaseName),
          }))
          .sort((a, b) => a.name.localeCompare(b.name)),
      ).toEqual(expectedKeys.sort((a, b) => a.name.localeCompare(b.name)));
      // TypeORM no agrega UNIQUE implícitos que el DDL no tenga.
      expect(meta.uniques).toEqual([]);
      expect(
        meta.foreignKeys
          .map(
            (fk) =>
              `${fk.name}:${fk.columnNames.join(',')}->${fk.referencedTablePath}(${fk.referencedColumnNames.join(',')}) ${fk.onDelete}/${fk.onUpdate}`,
          )
          .sort(),
      ).toEqual(ddl.fks.map(fkSignature).sort());
      expect(
        meta.checks
          .map((c) => ({ name: c.name, expression: c.expression }))
          .sort((a, b) => a.name.localeCompare(b.name)),
      ).toEqual([...ddl.checks].sort((a, b) => a.name.localeCompare(b.name)));
    },
  );

  it('D-G07-18: clinic_employees.clinic_id sigue NOT NULL aunque la relación con la membresía sea opcional', () => {
    const meta = ds.getMetadata(ClinicEmployee);
    expect(meta.findColumnWithDatabaseName('clinic_id')?.isNullable).toBe(
      false,
    );
    expect(meta.findColumnWithDatabaseName('membership_id')?.isNullable).toBe(
      true,
    );
    const composite = meta.foreignKeys.find(
      (fk) => fk.name === 'fk_clinic_employees_membership',
    )!;
    expect(
      composite.columns.map((c) => [c.databaseName, c.isNullable]),
    ).toEqual([
      ['clinic_id', false],
      ['membership_id', true],
    ]);
    expect(meta.findRelationWithPropertyPath('membership')?.isNullable).toBe(
      true,
    );
    expect(meta.findRelationWithPropertyPath('clinic')?.isNullable).toBe(false);
  });

  it('G06 no gana relaciones inversas al construir la metadata', () => {
    for (const target of [Clinic, ClinicRole]) {
      expect(ds.getMetadata(target).relations).toEqual([]);
    }
  });
});
