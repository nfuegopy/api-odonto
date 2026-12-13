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
  CLINIC_PERMISSIONS_CREATE_SQL,
  CLINIC_ROLE_PERMISSIONS_CREATE_SQL,
  CLINIC_ROLES_CREATE_SQL,
  CLINICS_AND_ROLES_CREATE_ORDER,
  CLINICS_AND_ROLES_DROP_ORDER,
  CLINICS_AND_ROLES_EMPTY_PREFLIGHTS,
  CLINICS_CREATE_SQL,
  CLINICS_TABLES_EXIST_PREFLIGHT_SQL,
  ClinicsAndRoles1800000000005,
} from '../migrations/1800000000005-ClinicsAndRoles';
import {
  CLINIC_STATUSES,
  Clinic,
} from '../../organizacion/entities/clinic.entity';
import { ClinicRole } from '../../organizacion/entities/clinic-role.entity';
import { ClinicPermission } from '../../organizacion/entities/clinic-permission.entity';
import { ClinicRolePermission } from '../../organizacion/entities/clinic-role-permission.entity';
import { PlatformRole } from '../../identidad/entities/platform-role.entity';
import { UserPlatformRole } from '../../identidad/entities/user-platform-role.entity';

const API_ROOT = resolve(__dirname, '../../..');
const ALL_DDL = CLINICS_AND_ROLES_CREATE_ORDER.join('\n');
const ENTITIES = [Clinic, ClinicRole, ClinicPermission, ClinicRolePermission];
const TABLES = [
  'clinics',
  'clinic_roles',
  'clinic_permissions',
  'clinic_role_permissions',
];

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

const allEmpty = () =>
  Object.fromEntries(
    CLINICS_AND_ROLES_EMPTY_PREFLIGHTS.map((sql) => [sql, [{ total: 0 }]]),
  );

const tablesOf = (sql: string, verb: 'CREATE TABLE' | 'DROP TABLE') =>
  [...sql.matchAll(new RegExp(`${verb} \`([a-z_]+)\``, 'g'))].map((m) => m[1]);

describe('OD-006-G06 — migración 05 ClinicsAndRoles (offline, QueryRunner simulado)', () => {
  it('nombre, archivo y dependencia coinciden con el manifiesto; registro sigue INCOMPLETE', () => {
    const descriptor = EXPECTED_BASELINE_MIGRATIONS.find((m) => m.order === 5);
    expect(descriptor).toMatchObject({
      className: 'ClinicsAndRoles1800000000005',
      fileName: '1800000000005-ClinicsAndRoles.ts',
      modulePath: 'src/database/migrations/1800000000005-ClinicsAndRoles.ts',
      dependsOnOrders: [2],
    });
    expect(existsSync(resolve(API_ROOT, descriptor!.modulePath))).toBe(true);
    expect(new ClinicsAndRoles1800000000005().name).toBe(
      'ClinicsAndRoles1800000000005',
    );
    expect(BASELINE_REGISTRY_STATUS).toBe('INCOMPLETE');
    expect(() => getExecutableBaselineRegistry()).toThrow(/status=INCOMPLETE/i);
  });

  it('up: preflight de inexistencia de las 4 tablas y creación en orden de dependencias', async () => {
    const { runner, queries } = createRunner({
      [CLINICS_TABLES_EXIST_PREFLIGHT_SQL]: [{ total: '0' }],
    });
    await new ClinicsAndRoles1800000000005().up(runner);
    expect(queries).toEqual([
      CLINICS_TABLES_EXIST_PREFLIGHT_SQL,
      CLINICS_CREATE_SQL,
      CLINIC_ROLES_CREATE_SQL,
      CLINIC_PERMISSIONS_CREATE_SQL,
      CLINIC_ROLE_PERMISSIONS_CREATE_SQL,
    ]);
    for (const table of TABLES) {
      expect(CLINICS_TABLES_EXIST_PREFLIGHT_SQL).toContain(`'${table}'`);
    }
    expect(CLINICS_TABLES_EXIST_PREFLIGHT_SQL).toContain(
      '`table_schema` = DATABASE()',
    );
    // La tabla de asignación se crea después de los dos catálogos que referencia.
    const order = tablesOf(ALL_DDL, 'CREATE TABLE');
    expect(order.indexOf('clinic_role_permissions')).toBeGreaterThan(
      order.indexOf('clinic_roles'),
    );
    expect(order.indexOf('clinic_role_permissions')).toBeGreaterThan(
      order.indexOf('clinic_permissions'),
    );
  });

  it.each([
    ['una tabla existe', [{ total: 1 }]],
    ['todas existen', [{ total: '4' }]],
    ['forma inesperada', [{ cuenta: 0 }]],
    ['indefinido', undefined],
  ])('up aborta sin DDL si %s', async (_caso, result) => {
    const { runner, queries } = createRunner({
      [CLINICS_TABLES_EXIST_PREFLIGHT_SQL]: result,
    });
    await expect(new ClinicsAndRoles1800000000005().up(runner)).rejects.toThrow(
      /abortada antes de DDL/,
    );
    expect(queries).toEqual([CLINICS_TABLES_EXIST_PREFLIGHT_SQL]);
  });

  it('DDL de clinics: tipos, nulabilidad, code único opcional, CHECK de estados y status SIN default', () => {
    for (const fragment of [
      'CREATE TABLE `clinics` (',
      '`id` int unsigned NOT NULL AUTO_INCREMENT',
      '`name` varchar(150) NOT NULL',
      '`code` varchar(64) NULL',
      '`status` varchar(20) NOT NULL,',
      '`created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)',
      '`updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)',
      'PRIMARY KEY (`id`)',
      'UNIQUE KEY `uq_clinics_code` (`code`)',
      "CONSTRAINT `chk_clinics_status` CHECK (`status` IN ('active', 'suspended', 'disabled'))",
      'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
    ]) {
      expect(CLINICS_CREATE_SQL).toContain(fragment);
    }
    const statusLine = CLINICS_CREATE_SQL.split('\n').find((l) =>
      l.includes('`status`'),
    );
    expect(statusLine).not.toMatch(/DEFAULT/i);
    expect(CLINICS_CREATE_SQL).not.toMatch(/FOREIGN KEY|REFERENCES/);
    expect(CLINICS_CREATE_SQL).not.toMatch(
      /ruc|fiscal|timbrado|contribuyente/i,
    );
  });

  it('DDL de clinic_roles y clinic_permissions: catálogos globales sin clinic_id y code único', () => {
    for (const fragment of [
      'CREATE TABLE `clinic_roles` (',
      '`id` int unsigned NOT NULL AUTO_INCREMENT',
      '`code` varchar(64) NOT NULL',
      '`name` varchar(100) NOT NULL',
      '`description` text NULL',
      'UNIQUE KEY `uq_clinic_roles_code` (`code`)',
    ]) {
      expect(CLINIC_ROLES_CREATE_SQL).toContain(fragment);
    }
    for (const fragment of [
      'CREATE TABLE `clinic_permissions` (',
      '`id` int unsigned NOT NULL AUTO_INCREMENT',
      '`code` varchar(100) NOT NULL',
      '`name` varchar(150) NOT NULL',
      '`description` text NULL',
      'UNIQUE KEY `uq_clinic_permissions_code` (`code`)',
    ]) {
      expect(CLINIC_PERMISSIONS_CREATE_SQL).toContain(fragment);
    }
    for (const sql of [
      CLINIC_ROLES_CREATE_SQL,
      CLINIC_PERMISSIONS_CREATE_SQL,
    ]) {
      expect(sql).not.toContain('`clinic_id`');
      expect(sql).not.toMatch(/FOREIGN KEY/);
      expect(sql).toContain(
        '`created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)',
      );
      expect(sql).toContain(
        '`updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)',
      );
    }
  });

  it('DDL de clinic_role_permissions: UNIQUE, índice, FKs RESTRICT, sin estado y solo created_at', () => {
    for (const fragment of [
      'CREATE TABLE `clinic_role_permissions` (',
      '`id` int unsigned NOT NULL AUTO_INCREMENT',
      '`role_id` int unsigned NOT NULL',
      '`permission_id` int unsigned NOT NULL',
      '`created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)',
      'UNIQUE KEY `uq_clinic_role_permissions_role_permission` (`role_id`, `permission_id`)',
      'KEY `idx_clinic_role_permissions_permission_id` (`permission_id`)',
      'CONSTRAINT `fk_clinic_role_permissions_role_id` FOREIGN KEY (`role_id`) REFERENCES `clinic_roles` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT',
      'CONSTRAINT `fk_clinic_role_permissions_permission_id` FOREIGN KEY (`permission_id`) REFERENCES `clinic_permissions` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT',
    ]) {
      expect(CLINIC_ROLE_PERMISSIONS_CREATE_SQL).toContain(fragment);
    }
    expect(CLINIC_ROLE_PERMISSIONS_CREATE_SQL).not.toMatch(
      /`status`|`updated_at`|`revoked_at`|`version`/,
    );
  });

  it('sin seeds ni permisos predeterminados: ningún DML, sin cascadas, sin desactivar FKs ni NOW() en CHECK', () => {
    // Sentencias DML (no confundir con "ON DELETE/ON UPDATE RESTRICT" de las FKs).
    expect(ALL_DDL).not.toMatch(
      /\bINSERT\s+INTO\b|\bUPDATE\s+`[a-z_]+`\s+SET\b|\bDELETE\s+FROM\b|\bREPLACE\s+INTO\b|FOREIGN_KEY_CHECKS/i,
    );
    expect(ALL_DDL).not.toMatch(/CASCADE|SET NULL|NO ACTION/i);
    expect(ALL_DDL).not.toMatch(/clinic_admin|dentist|staff_future/);
    const checks = ALL_DDL.split('\n').filter((l) => l.includes(' CHECK ('));
    expect(checks).toHaveLength(1);
    for (const line of checks) {
      expect(line).not.toMatch(/NOW\(|CURRENT_TIMESTAMP|UTC_TIMESTAMP|SELECT/i);
    }
    for (const line of ALL_DDL.split('\n').filter((l) =>
      l.includes('CURRENT_TIMESTAMP'),
    )) {
      expect(line).toMatch(
        /^ {2}`(created_at|updated_at)` datetime\(6\) NOT NULL DEFAULT CURRENT_TIMESTAMP\(6\)/,
      );
    }
    expect(ALL_DDL.match(/CREATE TABLE/g)).toHaveLength(4);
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

  it('sin acceso clínico desde roles de plataforma: solo referencias a los catálogos clínicos', () => {
    const referenced = [...ALL_DDL.matchAll(/REFERENCES `([a-z_]+)`/g)].map(
      (m) => m[1],
    );
    expect(referenced.sort()).toEqual(['clinic_permissions', 'clinic_roles']);
    expect(ALL_DDL).not.toMatch(
      /platform_roles|user_platform_roles|`usuarios`|REFERENCES `roles`/,
    );
  });

  it('down: preflight de vacío de las 4 tablas y DROP en orden inverso', async () => {
    const { runner, queries } = createRunner(allEmpty());
    await new ClinicsAndRoles1800000000005().down(runner);
    expect(queries).toEqual([
      ...CLINICS_AND_ROLES_EMPTY_PREFLIGHTS,
      ...CLINICS_AND_ROLES_DROP_ORDER,
    ]);
  });

  it.each(
    CLINICS_AND_ROLES_EMPTY_PREFLIGHTS.map((sql, i) => [TABLES[3 - i], sql]),
  )('down aborta sin DDL si %s tiene filas', async (_tabla, sql) => {
    const { runner, queries } = createRunner({
      ...allEmpty(),
      [sql]: [{ total: 2 }],
    });
    await expect(
      new ClinicsAndRoles1800000000005().down(runner),
    ).rejects.toThrow(/abortada antes de DDL/);
    expect(queries.some((q) => q.startsWith('DROP'))).toBe(false);
  });

  it('down aborta sin DDL ante preflight ilegible', async () => {
    const { runner, queries } = createRunner({
      ...allEmpty(),
      [CLINICS_AND_ROLES_EMPTY_PREFLIGHTS[2]]: [{}],
    });
    await expect(
      new ClinicsAndRoles1800000000005().down(runner),
    ).rejects.toThrow(/abortada antes de DDL/);
    expect(queries.some((q) => q.startsWith('DROP'))).toBe(false);
  });

  it('reversibilidad estructural: down elimina exactamente lo que up crea, en orden inverso', () => {
    const created = tablesOf(ALL_DDL, 'CREATE TABLE');
    const dropped = tablesOf(
      CLINICS_AND_ROLES_DROP_ORDER.join('\n'),
      'DROP TABLE',
    );
    expect(created).toEqual(TABLES);
    expect(dropped).toEqual([...created].reverse());
  });
});

describe('OD-006-G06 — metadata de entidades (sin conexión)', () => {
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

  it('tablas y PK int unsigned autoincrementales', () => {
    expect(ENTITIES.map(tableName)).toEqual(TABLES);
    for (const target of ENTITIES) {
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
  });

  it('Clinic: name, code opcional, status obligatorio SIN default y estados definidos', () => {
    expect(column(Clinic, 'name')).toMatchObject({
      type: 'varchar',
      length: 150,
      nullable: false,
    });
    expect(column(Clinic, 'code')).toMatchObject({
      type: 'varchar',
      length: 64,
      nullable: true,
    });
    expect(column(Clinic, 'status')).toMatchObject({
      type: 'varchar',
      length: 20,
      nullable: false,
    });
    expect(column(Clinic, 'status').default).toBeUndefined();
    expect(CLINIC_STATUSES).toEqual(['active', 'suspended', 'disabled']);
  });

  it('ClinicRole y ClinicPermission: longitudes, nulabilidad y sin clinic_id', () => {
    expect(column(ClinicRole, 'code')).toMatchObject({
      type: 'varchar',
      length: 64,
      nullable: false,
    });
    expect(column(ClinicRole, 'name')).toMatchObject({
      type: 'varchar',
      length: 100,
      nullable: false,
    });
    expect(column(ClinicRole, 'description')).toMatchObject({
      type: 'text',
      nullable: true,
    });
    expect(column(ClinicPermission, 'code')).toMatchObject({
      type: 'varchar',
      length: 100,
      nullable: false,
    });
    expect(column(ClinicPermission, 'name')).toMatchObject({
      type: 'varchar',
      length: 150,
      nullable: false,
    });
    expect(column(ClinicPermission, 'description')).toMatchObject({
      type: 'text',
      nullable: true,
    });
    for (const target of [ClinicRole, ClinicPermission]) {
      expect(
        storage.columns.some(
          (c) => c.target === target && c.propertyName === 'clinic_id',
        ),
      ).toBe(false);
    }
  });

  it('timestamps autorizados: created_at/updated_at en tres tablas y solo created_at en la asignación', () => {
    for (const target of [Clinic, ClinicRole, ClinicPermission]) {
      const created = column(target, 'created_at');
      const updated = column(target, 'updated_at');
      for (const c of [created, updated]) {
        expect(c).toMatchObject({
          type: 'datetime',
          precision: 6,
          nullable: false,
        });
        expect((c.default as () => string)()).toBe('CURRENT_TIMESTAMP(6)');
      }
      expect(updated.onUpdate).toBe('CURRENT_TIMESTAMP(6)');
      expect(created.onUpdate).toBeUndefined();
    }
    const props = storage.columns
      .filter((c) => c.target === ClinicRolePermission)
      .map((c) => c.propertyName)
      .sort();
    expect(props).toEqual(['created_at', 'id', 'permission_id', 'role_id']);
    expect(
      (column(ClinicRolePermission, 'created_at').default as () => string)(),
    ).toBe('CURRENT_TIMESTAMP(6)');
  });

  it('unicidad de códigos e índices con los mismos nombres que el DDL', () => {
    for (const [target, name, cols] of [
      [Clinic, 'uq_clinics_code', null],
      [ClinicRole, 'uq_clinic_roles_code', null],
      [ClinicPermission, 'uq_clinic_permissions_code', null],
      [
        ClinicRolePermission,
        'uq_clinic_role_permissions_role_permission',
        ['role_id', 'permission_id'],
      ],
    ] as const) {
      const index = storage.indices.find(
        (i) => i.target === target && i.name === name,
      );
      expect(index).toMatchObject({ unique: true });
      if (cols) expect(index?.columns).toEqual(cols);
      expect(ALL_DDL).toContain(`UNIQUE KEY \`${name}\``);
    }
    const support = storage.indices.find(
      (i) =>
        i.target === ClinicRolePermission &&
        i.name === 'idx_clinic_role_permissions_permission_id',
    );
    expect(support).toMatchObject({ columns: ['permission_id'] });
    expect(support?.unique).toBeFalsy();
  });

  it('FKs de la asignación: RESTRICT/RESTRICT hacia los catálogos clínicos con nombres del DDL', () => {
    for (const [prop, targetType, joinName, fkName] of [
      ['role', ClinicRole, 'role_id', 'fk_clinic_role_permissions_role_id'],
      [
        'permission',
        ClinicPermission,
        'permission_id',
        'fk_clinic_role_permissions_permission_id',
      ],
    ] as const) {
      const relation = storage.relations.find(
        (r) => r.target === ClinicRolePermission && r.propertyName === prop,
      );
      expect(relation?.relationType).toBe('many-to-one');
      expect(relation?.options).toMatchObject({
        nullable: false,
        onDelete: 'RESTRICT',
        onUpdate: 'RESTRICT',
      });
      expect((relation?.type as () => unknown)()).toBe(targetType);
      expect(
        storage.joinColumns.find(
          (j) => j.target === ClinicRolePermission && j.propertyName === prop,
        ),
      ).toMatchObject({ name: joinName, foreignKeyConstraintName: fkName });
    }
  });

  it('CHECK de estados de la entidad idéntico (nombre y expresión) al del DDL', () => {
    const checks = storage.checks.filter((c) =>
      ENTITIES.includes(c.target as never),
    );
    expect(checks.map((c) => c.name)).toEqual(['chk_clinics_status']);
    expect(checks[0].target).toBe(Clinic);
    expect(ALL_DDL).toContain(
      `CONSTRAINT \`${checks[0].name}\` CHECK (${checks[0].expression})`,
    );
  });

  it('sin relaciones hacia el ámbito de plataforma, usuarios ni tabla legacy roles; G05 intacto', () => {
    const targets = storage.relations
      .filter((r) => ENTITIES.includes(r.target as never))
      .map((r) => tableName((r.type as () => unknown)()));
    expect(targets.sort()).toEqual(['clinic_permissions', 'clinic_roles']);
    const platformRelations = storage.relations
      .filter((r) => r.target === PlatformRole || r.target === UserPlatformRole)
      .map((r) => tableName((r.type as () => unknown)()));
    expect(platformRelations.some((t) => /^clinic/.test(t ?? ''))).toBe(false);
  });

  it('coherencia con los descriptores del manifiesto M1 (registro sin modificar)', () => {
    const descriptors = TABLES.map((t) =>
      EXPECTED_BASELINE_ENTITIES.find((e) => e.tableName === t),
    );
    const expectedExports = [
      'Clinic',
      'ClinicRole',
      'ClinicPermission',
      'ClinicRolePermission',
    ];
    descriptors.forEach((d, i) => {
      expect(d).toBeDefined();
      expect(d!.exportName).toBe(expectedExports[i]);
      expect(existsSync(resolve(API_ROOT, d!.modulePath))).toBe(true);
      expect(d!.primaryKey).toMatchObject({
        columns: ['id'],
        dbType: 'int unsigned',
        composite: false,
      });
      expect(d!.implementationStatus).toBe('PENDING_NEW_ENTITY');
    });
    expect(descriptors[1]!.uniqueAndCheckInvariants).toContain('UNIQUE(code)');
    expect(descriptors[2]!.uniqueAndCheckInvariants).toContain('UNIQUE(code)');
    expect(descriptors[3]!.uniqueAndCheckInvariants).toContain(
      'UNIQUE(role_id,permission_id)',
    );
    expect(descriptors[3]!.foreignKeys).toEqual([
      expect.objectContaining({
        columns: ['role_id'],
        referencedTable: 'clinic_roles',
        onDelete: 'RESTRICT',
        onUpdate: 'RESTRICT',
      }),
      expect.objectContaining({
        columns: ['permission_id'],
        referencedTable: 'clinic_permissions',
        onDelete: 'RESTRICT',
        onUpdate: 'RESTRICT',
      }),
    ]);
  });

  it('metadata real construida por TypeORM sin conexión coincide con el DDL', async () => {
    // Sin initialize(): no abre conexiones; buildMetadatas() construye y valida la metadata.
    const ds = new DataSource({
      type: 'mysql',
      database: 'sin_conexion_validacion_offline',
      entities: ENTITIES,
    });
    // buildMetadatas() es protected en TypeORM; se invoca solo en esta prueba offline
    // para construir y validar la metadata real sin abrir conexiones.
    await (
      ds as unknown as { buildMetadatas(): Promise<void> }
    ).buildMetadatas();
    expect(ds.isInitialized).toBe(false);

    for (const target of ENTITIES) {
      const meta = ds.getMetadata(target);
      for (const col of meta.columns) {
        expect(ALL_DDL).toContain(`\`${col.databaseName}\` `);
      }
      for (const index of meta.indices) {
        expect(ALL_DDL).toContain(`KEY \`${index.name}\``);
      }
    }
    const assignment = ds.getMetadata(ClinicRolePermission);
    expect(
      assignment.foreignKeys
        .map(
          (fk) =>
            `${fk.name}:${fk.columnNames.join(',')}->${fk.referencedTablePath}(${fk.referencedColumnNames.join(',')}) ${fk.onDelete}/${fk.onUpdate}`,
        )
        .sort(),
    ).toEqual([
      'fk_clinic_role_permissions_permission_id:permission_id->clinic_permissions(id) RESTRICT/RESTRICT',
      'fk_clinic_role_permissions_role_id:role_id->clinic_roles(id) RESTRICT/RESTRICT',
    ]);
    expect(ds.getMetadata(Clinic).checks.map((c) => c.name)).toEqual([
      'chk_clinics_status',
    ]);
    expect(ds.getMetadata(Clinic).columns.map((c) => c.databaseName)).toEqual([
      'id',
      'name',
      'code',
      'status',
      'created_at',
      'updated_at',
    ]);
  });
});
