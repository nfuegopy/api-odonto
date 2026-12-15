import { readdirSync, readFileSync, statSync } from 'fs';
import { join, resolve } from 'path';
import { getMetadataArgsStorage } from 'typeorm';
import { BASELINE_REGISTRY_STATUS } from '../baseline.registry';
import {
  INSERT_ROLE_PERMISSION_SQL,
  ROLES_WITHOUT_PERMISSIONS,
  SEED_CATALOG,
  buildSeedPlan,
  validateSeedCatalog,
  type SeedCatalog,
} from '../seeds/roles.seed';
import {
  CATALOG_TABLES,
  REQUIRED_MIGRATIONS,
  parseSeedArgs,
  runSeeds,
  type SeedConnection,
  type SeedConnector,
} from '../seeds/run-seeds';
import { PlatformRole } from '../../identidad/entities/platform-role.entity';
import {
  CLINIC_PERMISSION_REQUIRES,
  missingRequiredPermissions,
} from '../../organizacion/clinic-role-codes';
import { ClinicRole } from '../../organizacion/entities/clinic-role.entity';
import { ClinicPermission } from '../../organizacion/entities/clinic-permission.entity';

const SRC = resolve(__dirname, '../..');
const ENV = { SEED_DB_USER: 'seed_test', SEED_DB_PASSWORD: 'x' };
const APPLY = [
  '--apply',
  '--database=odontologia_api_test',
  '--confirm=odontologia_api_test',
];

/**
 * Base simulada en memoria que entiende exactamente las sentencias del runner.
 * Permite probar idempotencia, transacción y abortos sin MySQL real.
 */
class FakeCatalogDb implements SeedConnection {
  db = 'odontologia_api_test';
  tz = '+00:00';
  tables: number = CATALOG_TABLES.length;
  migrations: number = REQUIRED_MIGRATIONS.length;
  failOnKey: string | null = null;
  /** Roles con `role.updated` auditado; null = sin tabla security_events. */
  managed: string[] | null = null;
  closed = false;
  log: string[] = [];
  data = {
    platform_roles: new Map<string, number>(),
    clinic_roles: new Map<string, number>(),
    clinic_permissions: new Map<string, number>(),
    crp: new Set<string>(),
  };
  private nextId = 1;
  private snapshot: string | null = null;

  private serialize() {
    return JSON.stringify({
      p: [...this.data.platform_roles],
      r: [...this.data.clinic_roles],
      c: [...this.data.clinic_permissions],
      x: [...this.data.crp],
      n: this.nextId,
    });
  }
  private restore(s: string) {
    const o = JSON.parse(s) as {
      p: [string, number][];
      r: [string, number][];
      c: [string, number][];
      x: string[];
      n: number;
    };
    this.data.platform_roles = new Map(o.p);
    this.data.clinic_roles = new Map(o.r);
    this.data.clinic_permissions = new Map(o.c);
    this.data.crp = new Set(o.x);
    this.nextId = o.n;
  }
  addRolePermission(role: string, perm: string) {
    if (!this.data.clinic_roles.has(role))
      this.data.clinic_roles.set(role, this.nextId++);
    if (!this.data.clinic_permissions.has(perm))
      this.data.clinic_permissions.set(perm, this.nextId++);
    this.data.crp.add(
      `${this.data.clinic_roles.get(role)}|${this.data.clinic_permissions.get(perm)}`,
    );
  }

  query(sql: string, params: readonly unknown[] = []): Promise<unknown> {
    this.log.push(sql);
    const p = params as string[];
    const table =
      /^(?:INSERT INTO|SELECT COUNT\(\*\) AS total FROM) `([a-z_]+)`/.exec(
        sql,
      )?.[1];
    if (sql.startsWith('SET time_zone')) return Promise.resolve(undefined);
    if (sql.startsWith('SELECT DATABASE()'))
      return Promise.resolve([{ db: this.db, tz: this.tz }]);
    if (p[0] === 'security_events')
      return Promise.resolve([{ total: this.managed ? 1 : 0 }]);
    if (sql.includes('FROM `security_events`'))
      return Promise.resolve((this.managed ?? []).map((role) => ({ role })));
    if (sql.includes('information_schema.tables'))
      return Promise.resolve([{ total: this.tables }]);
    if (sql.includes('FROM migrations'))
      return Promise.resolve([{ total: String(this.migrations) }]);
    if (sql === 'START TRANSACTION') {
      this.snapshot = this.serialize();
      return Promise.resolve(undefined);
    }
    if (sql === 'COMMIT') {
      this.snapshot = null;
      return Promise.resolve(undefined);
    }
    if (sql === 'ROLLBACK') {
      if (this.snapshot) this.restore(this.snapshot);
      this.snapshot = null;
      return Promise.resolve(undefined);
    }
    if (sql === INSERT_ROLE_PERMISSION_SQL) {
      if (this.failOnKey === `${p[0]}->${p[1]}`)
        return Promise.reject(new Error('fallo simulado'));
      const r = this.data.clinic_roles.get(p[0]);
      const c = this.data.clinic_permissions.get(p[1]);
      if (r === undefined || c === undefined || this.data.crp.has(`${r}|${c}`))
        return Promise.resolve({ affectedRows: 0 });
      this.data.crp.add(`${r}|${c}`);
      return Promise.resolve({ affectedRows: 1 });
    }
    if (
      sql.startsWith('INSERT INTO') &&
      table &&
      table !== 'clinic_role_permissions'
    ) {
      if (this.failOnKey === p[0])
        return Promise.reject(new Error('fallo simulado'));
      const map = this.data[table as 'platform_roles'];
      if (map.has(p[0])) return Promise.resolve({ affectedRows: 0 });
      map.set(p[0], this.nextId++);
      return Promise.resolve({ affectedRows: 1 });
    }
    if (sql.includes('FROM `clinic_role_permissions` x')) {
      const role = this.data.clinic_roles.get(p[0]);
      const n = [...this.data.crp].filter((k) => {
        const [r, c] = k.split('|').map(Number);
        if (r !== role) return false;
        return p.length === 1 || c === this.data.clinic_permissions.get(p[1]);
      }).length;
      return Promise.resolve([{ total: n }]);
    }
    if (table && sql.includes('WHERE `code` IN')) {
      const map = this.data[table as 'platform_roles'];
      return Promise.resolve([{ total: p.filter((c) => map.has(c)).length }]);
    }
    return Promise.reject(
      new Error(`SQL no esperado en la base simulada: ${sql}`),
    );
  }
  close() {
    this.closed = true;
    return Promise.resolve();
  }
  counts() {
    return [
      this.data.platform_roles.size,
      this.data.clinic_roles.size,
      this.data.clinic_permissions.size,
      this.data.crp.size,
    ];
  }
}

const connectorFor =
  (db: FakeCatalogDb): SeedConnector =>
  () =>
    Promise.resolve(db);
const silent = () => undefined;

describe('OD-006-G11 (V1-1) — catálogo mínimo de roles y permisos', () => {
  it('contiene exactamente los códigos aprobados (incluidos D-01 y receptionist), en minúsculas', () => {
    expect(SEED_CATALOG.platformRoles.map((e) => e.code)).toEqual([
      'platform_admin',
    ]);
    expect(SEED_CATALOG.clinicRoles.map((e) => e.code)).toEqual([
      'clinic_admin',
      'dentist',
      'receptionist',
      'staff_future',
    ]);
    expect(SEED_CATALOG.clinicPermissions).toHaveLength(18);
    expect(SEED_CATALOG.clinicRolePermissions).toHaveLength(31);
    for (const e of [
      ...SEED_CATALOG.platformRoles,
      ...SEED_CATALOG.clinicRoles,
      ...SEED_CATALOG.clinicPermissions,
    ]) {
      expect(e.code).toBe(e.code.toLowerCase());
      expect(e.name.trim().length).toBeGreaterThan(0);
    }
    expect(Object.isFrozen(SEED_CATALOG)).toBe(true);
  });

  it('las dependencias usan permisos del catálogo y los roles de base las cumplen', () => {
    const codes = SEED_CATALOG.clinicPermissions.map((p) => p.code);
    for (const [p, req] of Object.entries(CLINIC_PERMISSION_REQUIRES))
      for (const c of [p, ...req]) expect(codes).toContain(c);
    for (const role of ['clinic_admin', 'dentist', 'receptionist'])
      expect(
        missingRequiredPermissions(
          SEED_CATALOG.clinicRolePermissions
            .filter((a) => a.role === role)
            .map((a) => a.permission),
        ),
      ).toEqual([]);
  });

  it('staff_future no recibe permisos y está protegido por validación; dentist y receptionist tienen sus permisos mínimos', () => {
    const rolesWithPerms = SEED_CATALOG.clinicRolePermissions.map(
      (a) => a.role,
    );
    expect(rolesWithPerms).not.toContain('staff_future');
    expect(
      SEED_CATALOG.clinicRolePermissions.filter(
        (a) => a.role === 'clinic_admin',
      ),
    ).toHaveLength(14);
    expect(
      SEED_CATALOG.clinicRolePermissions.filter((a) => a.role === 'dentist'),
    ).toHaveLength(10);
    expect(
      SEED_CATALOG.clinicRolePermissions.filter(
        (a) => a.role === 'receptionist',
      ),
    ).toHaveLength(7);
    expect(ROLES_WITHOUT_PERMISSIONS).toEqual(['staff_future']);
    expect(validateSeedCatalog(SEED_CATALOG)).toEqual([]);
  });

  it.each([
    [
      'permiso para staff_future',
      {
        clinicRolePermissions: [
          { role: 'staff_future', permission: 'clinic.members.read' },
        ],
      },
      /reservado/,
    ],
    [
      'rol desconocido',
      {
        clinicRolePermissions: [
          { role: 'x', permission: 'clinic.members.read' },
        ],
      },
      /rol desconocido/,
    ],
    [
      'código en mayúsculas',
      { clinicRoles: [{ code: 'Clinic_Admin', name: 'x', description: null }] },
      /no permitido/,
    ],
    [
      'código duplicado sin distinguir mayúsculas',
      {
        platformRoles: [
          { code: 'platform_admin', name: 'a', description: null },
          { code: 'platform_admin', name: 'b', description: null },
        ],
      },
      /duplicado/,
    ],
  ])('validación rechaza: %s', (_caso, override, pattern) => {
    const bad = { ...SEED_CATALOG, ...override } as SeedCatalog;
    expect(validateSeedCatalog(bad).join(' ')).toMatch(pattern);
    expect(() => buildSeedPlan(bad)).toThrow(/Catálogo de seeds inválido/);
  });

  it('los códigos y nombres caben en las columnas reales de las entidades', () => {
    const storage = getMetadataArgsStorage();
    const length = (target: unknown, prop: string) =>
      Number(
        storage.columns.find(
          (c) => c.target === target && c.propertyName === prop,
        )?.options.length,
      );
    for (const [target, entries] of [
      [PlatformRole, SEED_CATALOG.platformRoles],
      [ClinicRole, SEED_CATALOG.clinicRoles],
      [ClinicPermission, SEED_CATALOG.clinicPermissions],
    ] as const) {
      const codeMax = length(target, 'code');
      const nameMax = length(target, 'name');
      expect(codeMax).toBeGreaterThan(0);
      for (const e of entries) {
        expect(e.code.length).toBeLessThanOrEqual(codeMax);
        expect(e.name.length).toBeLessThanOrEqual(nameMax);
      }
    }
  });
});

describe('OD-006-G11 (V1-1) — plan de sentencias', () => {
  const plan = buildSeedPlan();

  it('orden de dependencias: catálogos antes de la asignación', () => {
    const tables = plan.map((s) => s.table);
    const firstAssign = tables.indexOf('clinic_role_permissions');
    expect(firstAssign).toBeGreaterThan(0);
    expect(tables.slice(0, firstAssign)).not.toContain(
      'clinic_role_permissions',
    );
    expect(plan).toHaveLength(54);
    expect(plan.slice(0, 5).map((s) => `${s.table}:${s.key}`)).toEqual([
      'platform_roles:platform_admin',
      'clinic_roles:clinic_admin',
      'clinic_roles:dentist',
      'clinic_roles:receptionist',
      'clinic_roles:staff_future',
    ]);
  });

  it('idempotente y parametrizado: INSERT ... WHERE NOT EXISTS, sin valores literales', () => {
    for (const s of plan) {
      expect(s.sql).toMatch(
        /^INSERT INTO `[a-z_]+` .* WHERE NOT EXISTS \(SELECT 1 FROM /,
      );
      for (const value of s.params.filter((v) => v !== null)) {
        expect(s.sql).not.toContain(value);
      }
    }
  });

  it('solo toca catálogos: sin usuarios, contraseñas, clínicas, membresías ni asignaciones de plataforma', () => {
    const all = plan.map((s) => s.sql).join('\n');
    expect([...new Set(plan.map((s) => s.table))].sort()).toEqual(
      [...CATALOG_TABLES].sort(),
    );
    expect(all).not.toMatch(
      /usuarios|user_platform_roles|clinic_memberships|clinic_membership_roles|clinic_employees|`clinics`|password|token/i,
    );
    expect(all).not.toMatch(
      /\bUPDATE\b|\bDELETE\b|\bREPLACE\b|\bIGNORE\b|ON DUPLICATE|TRUNCATE|DROP/i,
    );
    expect(JSON.stringify(plan)).not.toMatch(/@|password|contraseña/i);
  });
});

describe('OD-006-G11 (V1-1) — runner sin ejecución automática', () => {
  it('argumentos: dry-run por defecto; apply exige base confirmada', () => {
    expect(parseSeedArgs([])).toEqual({ mode: 'dry-run' });
    expect(parseSeedArgs(['--dry-run'])).toEqual({ mode: 'dry-run' });
    expect(parseSeedArgs(APPLY)).toEqual({
      mode: 'apply',
      database: 'odontologia_api_test',
    });
    expect(() => parseSeedArgs(['--apply'])).toThrow(/exige --database/);
    expect(() =>
      parseSeedArgs(['--apply', '--database=a', '--confirm=b']),
    ).toThrow(/no coinciden/);
    expect(() =>
      parseSeedArgs(['--apply', '--dry-run', '--database=a', '--confirm=a']),
    ).toThrow(/no ambos/);
    expect(() => parseSeedArgs(['--force'])).toThrow(/no reconocido/);
    expect(() =>
      parseSeedArgs(['--apply', '--database=a;b', '--confirm=a;b']),
    ).toThrow(/no permitido/);
  });

  it('dry-run no conecta a MySQL', async () => {
    const connector = jest.fn(() =>
      Promise.reject(new Error('no debe conectar')),
    );
    const report = await runSeeds(['--dry-run'], {}, connector, silent);
    expect(connector).not.toHaveBeenCalled();
    expect(report).toMatchObject({
      mode: 'dry-run',
      planned: 54,
      inserted: [],
    });
  });

  it('apply sin credenciales de entorno, o con root, aborta antes de conectar', async () => {
    const connector = jest.fn(() =>
      Promise.reject(new Error('no debe conectar')),
    );
    await expect(runSeeds(APPLY, {}, connector, silent)).rejects.toThrow(
      /SEED_DB_USER/,
    );
    await expect(
      runSeeds(
        APPLY,
        { SEED_DB_USER: 'root', SEED_DB_PASSWORD: 'x' },
        connector,
        silent,
      ),
    ).rejects.toThrow(/root/);
    expect(connector).not.toHaveBeenCalled();
  });

  it('apply: inserta el catálogo completo en una transacción y lo verifica', async () => {
    const db = new FakeCatalogDb();
    const report = await runSeeds(APPLY, ENV, connectorFor(db), silent);
    expect(report.inserted).toHaveLength(54);
    expect(report.existing).toEqual([]);
    expect(db.counts()).toEqual([1, 4, 18, 31]);
    expect(db.log).toContain('START TRANSACTION');
    expect(db.log[db.log.length - 1]).toBe('COMMIT');
    expect(db.log.indexOf('START TRANSACTION')).toBeGreaterThan(
      db.log.findIndex((q) => q.includes('FROM migrations')),
    );
    expect(db.closed).toBe(true);
  });

  it('no repone los permisos que la plataforma quitó a un rol ya administrado', async () => {
    const db = new FakeCatalogDb();
    await runSeeds(APPLY, ENV, connectorFor(db), silent);
    const key = `${db.data.clinic_roles.get('receptionist')}|${db.data.clinic_permissions.get('clinic.patients.create')}`;
    db.data.crp.delete(key);
    db.managed = ['receptionist'];
    const second = await runSeeds(APPLY, ENV, connectorFor(db), silent);
    expect(second.inserted).toEqual([]);
    expect(db.data.crp.has(key)).toBe(false);
  });

  it('idempotencia: una segunda ejecución no inserta nada y deja los mismos conteos', async () => {
    const db = new FakeCatalogDb();
    await runSeeds(APPLY, ENV, connectorFor(db), silent);
    const before = db.counts();
    const ids = JSON.stringify([...db.data.clinic_roles]);
    const second = await runSeeds(APPLY, ENV, connectorFor(db), silent);
    expect(second.inserted).toEqual([]);
    expect(second.existing).toHaveLength(54);
    expect(db.counts()).toEqual(before);
    expect(JSON.stringify([...db.data.clinic_roles])).toBe(ids);
  });

  it.each([
    [
      'la base conectada no es la confirmada',
      (d: FakeCatalogDb) => (d.db = 'odontologia_api_dev'),
      /distinta de la confirmada/,
    ],
    [
      'la sesión no queda en UTC',
      (d: FakeCatalogDb) => (d.tz = 'SYSTEM'),
      /UTC/,
    ],
    [
      'faltan tablas de catálogo',
      (d: FakeCatalogDb) => (d.tables = 3),
      /Faltan tablas/,
    ],
    [
      'faltan las migraciones 04/05',
      (d: FakeCatalogDb) => (d.migrations = 1),
      /migraciones 04 y 05/,
    ],
  ])('preflight aborta sin escribir si %s', async (_caso, mutate, pattern) => {
    const db = new FakeCatalogDb();
    mutate(db);
    await expect(
      runSeeds(APPLY, ENV, connectorFor(db), silent),
    ).rejects.toThrow(pattern);
    expect(
      db.log.some((q) => q.startsWith('INSERT') || q === 'START TRANSACTION'),
    ).toBe(false);
    expect(db.counts()).toEqual([0, 0, 0, 0]);
    expect(db.closed).toBe(true);
  });

  it('un fallo a mitad del plan hace ROLLBACK y no deja filas parciales', async () => {
    const db = new FakeCatalogDb();
    db.failOnKey = 'clinic.members.read';
    await expect(
      runSeeds(APPLY, ENV, connectorFor(db), silent),
    ).rejects.toThrow(/fallo simulado/);
    expect(db.log[db.log.length - 1]).toBe('ROLLBACK');
    expect(db.log).not.toContain('COMMIT');
    expect(db.counts()).toEqual([0, 0, 0, 0]);
  });

  it('si staff_future ya tiene permisos en la base, la verificación hace ROLLBACK', async () => {
    const db = new FakeCatalogDb();
    db.addRolePermission('staff_future', 'clinic.members.read');
    const before = db.counts();
    await expect(
      runSeeds(APPLY, ENV, connectorFor(db), silent),
    ).rejects.toThrow(/reservado staff_future/);
    expect(db.log[db.log.length - 1]).toBe('ROLLBACK');
    expect(db.counts()).toEqual(before);
  });

  it('ningún módulo de la aplicación importa los seeds (sin ejecución automática)', () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) {
          // Solo migraciones versionadas pueden reutilizar buildSeedPlan (D-01);
          // ningún servicio/controlador/módulo de ejecución importa seeds.
          if (!/[\\/]database[\\/](seeds|tests|migrations)$/.test(full))
            walk(full);
        } else if (
          full.endsWith('.ts') &&
          /from ['"][^'"]*seeds\//.test(readFileSync(full, 'utf8'))
        ) {
          offenders.push(full);
        }
      }
    };
    walk(SRC);
    expect(offenders).toEqual([]);
    expect(
      readFileSync(join(SRC, 'database/seeds/run-seeds.ts'), 'utf8'),
    ).toContain('if (require.main === module)');
    expect(BASELINE_REGISTRY_STATUS).toBe('INCOMPLETE');
  });
});
