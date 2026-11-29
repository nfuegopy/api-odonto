import { existsSync } from 'fs';
import { resolve } from 'path';
import { getMetadataArgsStorage, type QueryRunner } from 'typeorm';
import {
  BASELINE_REGISTRY_STATUS,
  EXPECTED_BASELINE_ENTITIES,
  EXPECTED_BASELINE_MIGRATIONS,
  getExecutableBaselineRegistry,
} from '../baseline.registry';
import {
  PLATFORM_ROLES_CREATE_SQL,
  PLATFORM_ROLES_DROP_SQL,
  PLATFORM_ROLES_EMPTY_PREFLIGHT_SQL,
  PLATFORM_ROLES_TABLES_EXIST_PREFLIGHT_SQL,
  PlatformRoles1800000000004,
  USER_PLATFORM_ROLES_CREATE_SQL,
  USER_PLATFORM_ROLES_DROP_SQL,
  USER_PLATFORM_ROLES_EMPTY_PREFLIGHT_SQL,
} from '../migrations/1800000000004-PlatformRoles';
import { PlatformRole } from '../../identidad/entities/platform-role.entity';
import {
  PLATFORM_ROLE_ASSIGNMENT_STATUSES,
  UserPlatformRole,
} from '../../identidad/entities/user-platform-role.entity';
import { Usuario } from '../../gestion/usuarios/entities/usuario.entity';

const API_ROOT = resolve(__dirname, '../../..');
const ALL_DDL = [
  PLATFORM_ROLES_CREATE_SQL,
  USER_PLATFORM_ROLES_CREATE_SQL,
].join('\n');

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

const tablesOf = (sql: string, verb: 'CREATE TABLE' | 'DROP TABLE') =>
  [...sql.matchAll(new RegExp(`${verb} \`([a-z_]+)\``, 'g'))].map((m) => m[1]);

describe('OD-006-G05 — migración 04 PlatformRoles (offline, QueryRunner simulado)', () => {
  it('nombre, archivo y dependencia coinciden con el manifiesto; registro sigue INCOMPLETE', () => {
    const descriptor = EXPECTED_BASELINE_MIGRATIONS.find((m) => m.order === 4);
    expect(descriptor).toMatchObject({
      className: 'PlatformRoles1800000000004',
      fileName: '1800000000004-PlatformRoles.ts',
      modulePath: 'src/database/migrations/1800000000004-PlatformRoles.ts',
      dependsOnOrders: [2],
    });
    expect(existsSync(resolve(API_ROOT, descriptor!.modulePath))).toBe(true);
    expect(new PlatformRoles1800000000004().name).toBe(
      'PlatformRoles1800000000004',
    );
    expect(BASELINE_REGISTRY_STATUS).toBe('INCOMPLETE');
    expect(() => getExecutableBaselineRegistry()).toThrow(/status=INCOMPLETE/i);
  });

  it('up: preflight de inexistencia y luego platform_roles -> user_platform_roles', async () => {
    const { runner, queries } = createRunner({
      [PLATFORM_ROLES_TABLES_EXIST_PREFLIGHT_SQL]: [{ total: '0' }],
    });
    await new PlatformRoles1800000000004().up(runner);
    expect(queries).toEqual([
      PLATFORM_ROLES_TABLES_EXIST_PREFLIGHT_SQL,
      PLATFORM_ROLES_CREATE_SQL,
      USER_PLATFORM_ROLES_CREATE_SQL,
    ]);
    expect(PLATFORM_ROLES_TABLES_EXIST_PREFLIGHT_SQL).toContain(
      '`table_schema` = DATABASE()',
    );
    expect(PLATFORM_ROLES_TABLES_EXIST_PREFLIGHT_SQL).toContain(
      "('platform_roles', 'user_platform_roles')",
    );
  });

  it.each([
    ['una tabla ya existe', [{ total: 1 }]],
    ['ambas existen', [{ total: '2' }]],
    ['forma inesperada', [{}]],
    ['indefinido', undefined],
  ])('up aborta sin DDL si %s', async (_caso, result) => {
    const { runner, queries } = createRunner({
      [PLATFORM_ROLES_TABLES_EXIST_PREFLIGHT_SQL]: result,
    });
    await expect(new PlatformRoles1800000000004().up(runner)).rejects.toThrow(
      /abortada antes de DDL/,
    );
    expect(queries).toEqual([PLATFORM_ROLES_TABLES_EXIST_PREFLIGHT_SQL]);
  });

  it('DDL de platform_roles: tipos, nulabilidad, UNIQUE(code) y timestamps UTC', () => {
    for (const fragment of [
      'CREATE TABLE `platform_roles` (',
      '`id` int unsigned NOT NULL AUTO_INCREMENT',
      '`code` varchar(64) NOT NULL',
      '`name` varchar(100) NOT NULL',
      '`description` text NULL',
      '`created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)',
      '`updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)',
      'PRIMARY KEY (`id`)',
      'UNIQUE KEY `uq_platform_roles_code` (`code`)',
      'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
    ]) {
      expect(PLATFORM_ROLES_CREATE_SQL).toContain(fragment);
    }
    expect(PLATFORM_ROLES_CREATE_SQL).not.toMatch(/FOREIGN KEY|REFERENCES/);
  });

  it('DDL de user_platform_roles: FKs RESTRICT, UNIQUE, índice, estados, revocación, versión y timestamps', () => {
    for (const fragment of [
      'CREATE TABLE `user_platform_roles` (',
      '`id` int unsigned NOT NULL AUTO_INCREMENT',
      '`user_id` int unsigned NOT NULL',
      '`role_id` int unsigned NOT NULL',
      "`status` varchar(20) NOT NULL DEFAULT 'active'",
      '`revoked_at` datetime(6) NULL',
      '`version` int unsigned NOT NULL DEFAULT 1',
      '`created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)',
      '`updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)',
      'UNIQUE KEY `uq_user_platform_roles_user_role` (`user_id`, `role_id`)',
      'KEY `idx_user_platform_roles_role_id` (`role_id`)',
      'CONSTRAINT `fk_user_platform_roles_user_id` FOREIGN KEY (`user_id`) REFERENCES `usuarios` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT',
      'CONSTRAINT `fk_user_platform_roles_role_id` FOREIGN KEY (`role_id`) REFERENCES `platform_roles` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT',
      "CONSTRAINT `chk_user_platform_roles_status` CHECK (`status` IN ('active', 'revoked'))",
      "CONSTRAINT `chk_user_platform_roles_revocation` CHECK ((`status` = 'active' AND `revoked_at` IS NULL) OR (`status` = 'revoked' AND `revoked_at` IS NOT NULL))",
      'CONSTRAINT `chk_user_platform_roles_version` CHECK (`version` >= 1)',
      'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
    ]) {
      expect(USER_PLATFORM_ROLES_CREATE_SQL).toContain(fragment);
    }
  });

  it('sin datos, sin acciones en cascada, sin desactivar FKs y sin NOW() en CHECKs', () => {
    // Sentencias DML (no confundir con las cláusulas "ON DELETE/ON UPDATE RESTRICT" de las FKs).
    expect(ALL_DDL).not.toMatch(
      /\bINSERT\s+INTO\b|\bUPDATE\s+`[a-z_]+`\s+SET\b|\bDELETE\s+FROM\b|\bREPLACE\s+INTO\b|FOREIGN_KEY_CHECKS/i,
    );
    expect(ALL_DDL).not.toMatch(/CASCADE|SET NULL|NO ACTION/i);
    const checks = ALL_DDL.split('\n').filter((l) => l.includes(' CHECK ('));
    expect(checks).toHaveLength(3);
    for (const line of checks) {
      expect(line).not.toMatch(/NOW\(|CURRENT_TIMESTAMP|UTC_TIMESTAMP|SELECT/i);
    }
    // CURRENT_TIMESTAMP solo aparece en defaults de timestamps.
    for (const line of ALL_DDL.split('\n').filter((l) =>
      l.includes('CURRENT_TIMESTAMP'),
    )) {
      expect(line).toMatch(
        /^ {2}`(created_at|updated_at)` datetime\(6\) NOT NULL DEFAULT CURRENT_TIMESTAMP\(6\)/,
      );
    }
    expect(ALL_DDL.match(/CREATE TABLE/g)).toHaveLength(2);
  });

  it('sin acceso clínico implícito: ninguna referencia a clínicas, membresías ni a la tabla legacy roles', () => {
    expect(ALL_DDL).not.toMatch(/clinic|membership|employee/i);
    expect(ALL_DDL).not.toMatch(/REFERENCES `roles`/);
    const referenced = [...ALL_DDL.matchAll(/REFERENCES `([a-z_]+)`/g)].map(
      (m) => m[1],
    );
    expect(referenced.sort()).toEqual(['platform_roles', 'usuarios']);
  });

  it('down: preflight de vacío de ambas tablas y DROP en orden inverso', async () => {
    const { runner, queries } = createRunner({
      [USER_PLATFORM_ROLES_EMPTY_PREFLIGHT_SQL]: [{ total: 0 }],
      [PLATFORM_ROLES_EMPTY_PREFLIGHT_SQL]: [{ total: '0' }],
    });
    await new PlatformRoles1800000000004().down(runner);
    expect(queries).toEqual([
      USER_PLATFORM_ROLES_EMPTY_PREFLIGHT_SQL,
      PLATFORM_ROLES_EMPTY_PREFLIGHT_SQL,
      USER_PLATFORM_ROLES_DROP_SQL,
      PLATFORM_ROLES_DROP_SQL,
    ]);
  });

  it.each([
    ['asignaciones existentes', [{ total: 3 }], [{ total: 0 }]],
    ['roles existentes', [{ total: 0 }], [{ total: 1 }]],
    ['preflight ilegible', [{}], [{ total: 0 }]],
    ['preflight indefinido', undefined, undefined],
  ])('down aborta sin DDL ante %s', async (_caso, assignments, roles) => {
    const { runner, queries } = createRunner({
      [USER_PLATFORM_ROLES_EMPTY_PREFLIGHT_SQL]: assignments,
      [PLATFORM_ROLES_EMPTY_PREFLIGHT_SQL]: roles,
    });
    await expect(new PlatformRoles1800000000004().down(runner)).rejects.toThrow(
      /abortada antes de DDL/,
    );
    expect(queries.some((q) => q.startsWith('DROP'))).toBe(false);
  });

  it('reversibilidad estructural: down elimina exactamente lo que up crea, en orden inverso', () => {
    const created = tablesOf(ALL_DDL, 'CREATE TABLE');
    const dropped = tablesOf(
      [USER_PLATFORM_ROLES_DROP_SQL, PLATFORM_ROLES_DROP_SQL].join('\n'),
      'DROP TABLE',
    );
    expect(created).toEqual(['platform_roles', 'user_platform_roles']);
    expect(dropped).toEqual([...created].reverse());
  });
});

describe('OD-006-G05 — metadata de entidades (sin conexión)', () => {
  const storage = getMetadataArgsStorage();
  const column = (target: unknown, prop: string) => {
    const found = storage.columns.find(
      (c) => c.target === target && c.propertyName === prop,
    );
    if (!found) throw new Error(`columna ${prop} ausente`);
    return found.options;
  };
  const generated = (target: unknown) =>
    storage.generations.find(
      (g) => g.target === target && g.propertyName === 'id',
    );
  const tableName = (target: unknown) =>
    storage.tables.find((t) => t.target === target)?.name;

  it('tablas y PK int unsigned autoincrementales', () => {
    expect(tableName(PlatformRole)).toBe('platform_roles');
    expect(tableName(UserPlatformRole)).toBe('user_platform_roles');
    for (const target of [PlatformRole, UserPlatformRole]) {
      expect(column(target, 'id')).toMatchObject({
        type: 'int',
        unsigned: true,
      });
      expect(generated(target)?.strategy).toBe('increment');
    }
  });

  it('PlatformRole: columnas, nulabilidad, UNIQUE(code) y timestamps coherentes con el DDL', () => {
    expect(column(PlatformRole, 'code')).toMatchObject({
      type: 'varchar',
      length: 64,
      nullable: false,
    });
    expect(column(PlatformRole, 'name')).toMatchObject({
      type: 'varchar',
      length: 100,
      nullable: false,
    });
    expect(column(PlatformRole, 'description')).toMatchObject({
      type: 'text',
      nullable: true,
    });
    expect(
      storage.indices.find(
        (i) => i.target === PlatformRole && i.name === 'uq_platform_roles_code',
      ),
    ).toMatchObject({ unique: true });
  });

  it('UserPlatformRole: columnas, estados, revocación, versión y nulabilidad', () => {
    expect(column(UserPlatformRole, 'user_id')).toMatchObject({
      type: 'int',
      unsigned: true,
      nullable: false,
    });
    expect(column(UserPlatformRole, 'role_id')).toMatchObject({
      type: 'int',
      unsigned: true,
      nullable: false,
    });
    expect(column(UserPlatformRole, 'status')).toMatchObject({
      type: 'varchar',
      length: 20,
      nullable: false,
      default: 'active',
    });
    expect(column(UserPlatformRole, 'revoked_at')).toMatchObject({
      type: 'datetime',
      precision: 6,
      nullable: true,
    });
    expect(column(UserPlatformRole, 'version')).toMatchObject({
      type: 'int',
      unsigned: true,
      nullable: false,
      default: 1,
    });
    expect(PLATFORM_ROLE_ASSIGNMENT_STATUSES).toEqual(['active', 'revoked']);
  });

  it.each([PlatformRole, UserPlatformRole])(
    'timestamps DATETIME(6) con default/onUpdate CURRENT_TIMESTAMP(6) (%p)',
    (target) => {
      const created = column(target, 'created_at');
      const updated = column(target, 'updated_at');
      for (const c of [created, updated]) {
        expect(c).toMatchObject({
          type: 'datetime',
          precision: 6,
          nullable: false,
        });
        expect(typeof c.default).toBe('function');
        expect((c.default as () => string)()).toBe('CURRENT_TIMESTAMP(6)');
      }
      expect(created.onUpdate).toBeUndefined();
      expect(updated.onUpdate).toBe('CURRENT_TIMESTAMP(6)');
    },
  );

  it('índices UNIQUE y de soporte con los mismos nombres y columnas que el DDL', () => {
    const indices = storage.indices.filter(
      (i) => i.target === UserPlatformRole,
    );
    expect(
      indices.find((i) => i.name === 'uq_user_platform_roles_user_role'),
    ).toMatchObject({
      unique: true,
      columns: ['user_id', 'role_id'],
    });
    const support = indices.find(
      (i) => i.name === 'idx_user_platform_roles_role_id',
    );
    expect(support).toMatchObject({ columns: ['role_id'] });
    expect(support?.unique).toBeFalsy();
  });

  it('FKs hacia usuarios y platform_roles: RESTRICT/RESTRICT, nombres del DDL y tipos compatibles', () => {
    const relation = (prop: string) =>
      storage.relations.find(
        (r) => r.target === UserPlatformRole && r.propertyName === prop,
      );
    const join = (prop: string) =>
      storage.joinColumns.find(
        (j) => j.target === UserPlatformRole && j.propertyName === prop,
      );

    for (const [prop, targetType, joinName, fkName] of [
      ['user', Usuario, 'user_id', 'fk_user_platform_roles_user_id'],
      ['role', PlatformRole, 'role_id', 'fk_user_platform_roles_role_id'],
    ] as const) {
      expect(relation(prop)?.relationType).toBe('many-to-one');
      expect(relation(prop)?.options).toMatchObject({
        nullable: false,
        onDelete: 'RESTRICT',
        onUpdate: 'RESTRICT',
      });
      expect((relation(prop)?.type as () => unknown)()).toBe(targetType);
      expect(join(prop)).toMatchObject({
        name: joinName,
        foreignKeyConstraintName: fkName,
      });
      expect(ALL_DDL).toContain(
        `CONSTRAINT \`${fkName}\` FOREIGN KEY (\`${joinName}\`)`,
      );
    }
    // Integridad de referencia hacia usuarios: la PK referenciada también es int unsigned.
    expect(column(Usuario, 'id')).toMatchObject({
      type: 'int',
      unsigned: true,
    });
  });

  it('CHECKs de la entidad idénticos (nombre y expresión) a los del DDL', () => {
    const checks = storage.checks.filter((c) => c.target === UserPlatformRole);
    expect(checks.map((c) => c.name).sort()).toEqual([
      'chk_user_platform_roles_revocation',
      'chk_user_platform_roles_status',
      'chk_user_platform_roles_version',
    ]);
    for (const check of checks) {
      expect(ALL_DDL).toContain(
        `CONSTRAINT \`${check.name}\` CHECK (${check.expression})`,
      );
    }
    expect(
      storage.checks.filter((c) => c.target === PlatformRole),
    ).toHaveLength(0);
  });

  it('sin acceso clínico implícito ni cambios en Usuario', () => {
    const relationTargets = storage.relations
      .filter((r) => r.target === PlatformRole || r.target === UserPlatformRole)
      .map((r) => tableName((r.type as () => unknown)()));
    expect(relationTargets.sort()).toEqual(['platform_roles', 'usuarios']);
    expect(relationTargets.some((t) => /clinic|^roles$/.test(t ?? ''))).toBe(
      false,
    );
    // Usuario no gana relaciones nuevas hacia roles de plataforma (G05 no toca Usuario).
    const usuarioRelations = storage.relations
      .filter((r) => r.target === Usuario)
      .map((r) => tableName((r.type as () => unknown)()));
    expect(usuarioRelations).not.toContain('platform_roles');
    expect(usuarioRelations).not.toContain('user_platform_roles');
  });

  it('coherencia con los descriptores del manifiesto M1 (sin modificar el registro)', () => {
    const descriptor = (table: string) =>
      EXPECTED_BASELINE_ENTITIES.find((e) => e.tableName === table);
    const roles = descriptor('platform_roles');
    const assignments = descriptor('user_platform_roles');

    expect(roles).toMatchObject({
      exportName: 'PlatformRole',
      modulePath: 'src/identidad/entities/platform-role.entity.ts',
    });
    expect(assignments).toMatchObject({
      exportName: 'UserPlatformRole',
      modulePath: 'src/identidad/entities/user-platform-role.entity.ts',
    });
    for (const d of [roles!, assignments!]) {
      expect(existsSync(resolve(API_ROOT, d.modulePath))).toBe(true);
      expect(d.primaryKey).toMatchObject({
        columns: ['id'],
        dbType: 'int unsigned',
        composite: false,
      });
      // El registro permanece sin actualizar en este ticket (estado declarativo intacto).
      expect(d.implementationStatus).toBe('PENDING_NEW_ENTITY');
    }
    expect(roles!.uniqueAndCheckInvariants).toContain('UNIQUE(code)');
    expect(assignments!.uniqueAndCheckInvariants).toContain(
      'UNIQUE(user_id,role_id)',
    );
    expect(assignments!.foreignKeys).toEqual([
      expect.objectContaining({
        columns: ['user_id'],
        referencedTable: 'usuarios',
        onDelete: 'RESTRICT',
        onUpdate: 'RESTRICT',
      }),
      expect.objectContaining({
        columns: ['role_id'],
        referencedTable: 'platform_roles',
        onDelete: 'RESTRICT',
        onUpdate: 'RESTRICT',
      }),
    ]);
  });
});
