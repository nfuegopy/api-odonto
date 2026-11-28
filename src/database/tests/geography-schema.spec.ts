import {
  DefaultNamingStrategy,
  getMetadataArgsStorage,
  type QueryRunner,
} from 'typeorm';
import { Ciudad } from '../../referenciales/geograficos/ciudad/entities/ciudad.entity';
import { CiudadService } from '../../referenciales/geograficos/ciudad/ciudad.service';
import { DepartamentoService } from '../../referenciales/geograficos/departamento/departamento.service';
import { PaisService } from '../../referenciales/geograficos/pais/pais.service';
import {
  DEPARTAMENTO_TIPOS,
  Departamento,
} from '../../referenciales/geograficos/departamento/entities/departamento.entity';
import { Pais } from '../../referenciales/geograficos/pais/entities/pais.entity';
import {
  BASELINE_REGISTRY_STATUS,
  getExecutableBaselineRegistry,
} from '../baseline.registry';
import { IdentityLegacyBaseline1800000000001 } from '../migrations/1800000000001-IdentityLegacyBaseline';
import * as GeographicPartModule from '../migrations/parts/geographic-keys.part';
import {
  downGeographicKeys,
  GEOGRAPHIC_TABLES,
  upGeographicKeys,
} from '../migrations/parts/geographic-keys.part';

function createGeographicMockRunner(
  counts: Partial<Record<'paises' | 'departamentos' | 'ciudades', number>> = {},
): {
  runner: QueryRunner;
  queries: string[];
} {
  const queries: string[] = [];
  const runner = {
    query: jest.fn(async (sql: string) => {
      queries.push(sql);
      if (sql === 'SELECT COUNT(*) AS row_count FROM `paises`') {
        return [{ row_count: counts.paises ?? 0 }];
      }
      if (sql === 'SELECT COUNT(*) AS row_count FROM `departamentos`') {
        return [{ row_count: counts.departamentos ?? 0 }];
      }
      if (sql === 'SELECT COUNT(*) AS row_count FROM `ciudades`') {
        return [{ row_count: counts.ciudades ?? 0 }];
      }
      return undefined;
    }),
  } as unknown as QueryRunner;

  return { runner, queries };
}

describe.each([
  { table: 'paises', Service: PaisService, parent: {} },
  {
    table: 'departamentos',
    Service: DepartamentoService,
    parent: { pais_id: 2 },
  },
  { table: 'ciudades', Service: CiudadService, parent: { departamento_id: 3 } },
])('legacy geographic writes: $table', ({ Service, parent }) => {
  const uuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

  function setup() {
    const stored = {
      id: 1,
      nombre: 'Original',
      ...parent,
      codigo_aplicacion: 'existing-app-key',
      codigo_oficial: 'existing-official-key',
    };
    const repository = {
      create: jest.fn((value) => value),
      save: jest.fn(async (value) => value),
      findOne: jest.fn(async () => ({ ...stored })),
      merge: jest.fn(Object.assign),
    };
    return { service: new Service(repository as never), repository };
  }

  it('generates a server-owned key for each single and bulk insert', async () => {
    const { service, repository } = setup();
    const single = {
      nombre: 'Uno',
      ...parent,
      id: 99,
      codigo_aplicacion: 'client-key',
    };
    const batch = [
      { nombre: 'Dos', ...parent, codigo_oficial: 'client-official-key' },
      { nombre: 'Tres', ...parent },
    ];

    await service.create(single as never);
    await service.createMasivo(batch as never);

    const [[savedSingle], [savedBatch]] = repository.save.mock.calls;
    expect(savedSingle).toEqual({
      nombre: 'Uno',
      ...parent,
      codigo_aplicacion: expect.stringMatching(uuid),
    });
    expect(savedBatch).toEqual([
      {
        nombre: 'Dos',
        ...parent,
        codigo_aplicacion: expect.stringMatching(uuid),
      },
      {
        nombre: 'Tres',
        ...parent,
        codigo_aplicacion: expect.stringMatching(uuid),
      },
    ]);
    expect(
      new Set([savedSingle, ...savedBatch].map((row) => row.codigo_aplicacion))
        .size,
    ).toBe(3);
  });

  it('retains existing application and official codes when renaming', async () => {
    const { service, repository } = setup();
    await service.update(1, { nombre: 'Nuevo nombre' });
    expect(repository.save).toHaveBeenCalledWith({
      id: 1,
      nombre: 'Nuevo nombre',
      ...parent,
      codigo_aplicacion: 'existing-app-key',
      codigo_oficial: 'existing-official-key',
    });
  });
});

describe('OD-006-L2-A1/A3 — Entidades geográficas, sin UNIQUE duplicado, y helper upGeographicKeys/downGeographicKeys', () => {
  it('verifica por metadata offline ausencia de unique:true redundante en columnas y coincidencia exacta de nombres/columnas/FKs con L1+02', async () => {
    const storage = getMetadataArgsStorage();
    const naming = new DefaultNamingStrategy();

    expect(DEPARTAMENTO_TIPOS).toEqual(['department', 'capital']);
    expect(Object.isFrozen(GEOGRAPHIC_TABLES)).toBe(true);

    // Ninguna entidad geográfica debe tener unique:true a nivel de @Column (evita UQ implícitos duplicados)
    for (const EntityClass of [Pais, Departamento, Ciudad]) {
      const colsWithImplicitUnique = storage.columns.filter(
        (c) => c.target === EntityClass && c.options.unique === true,
      );
      expect(colsWithImplicitUnique).toHaveLength(0);
    }

    // 1. Pais: columnas y @Unique nombrados exactos
    const paisCols = storage.columns.filter((c) => c.target === Pais);
    expect(paisCols.map((c) => c.propertyName)).toEqual([
      'id',
      'nombre',
      'codigo_aplicacion',
      'codigo_oficial',
    ]);
    expect(
      paisCols.find((c) => c.propertyName === 'codigo_aplicacion')?.options,
    ).toMatchObject({
      type: 'varchar',
      length: 64,
      nullable: false,
    });
    expect(
      paisCols.find((c) => c.propertyName === 'codigo_oficial')?.options,
    ).toMatchObject({
      type: 'varchar',
      length: 32,
      nullable: true,
      default: null,
    });

    const paisUniques = storage.uniques
      .filter((u) => u.target === Pais)
      .map((u) => ({
        name:
          u.name ??
          naming.uniqueConstraintName('paises', (u.columns as string[]) ?? []),
        columns: u.columns,
      }));
    expect(paisUniques).toEqual(
      expect.arrayContaining([
        { name: 'uq_paises_nombre', columns: ['nombre'] },
        {
          name: 'uq_paises_codigo_aplicacion',
          columns: ['codigo_aplicacion'],
        },
        { name: 'uq_paises_codigo_oficial', columns: ['codigo_oficial'] },
      ]),
    );
    expect(paisUniques).toHaveLength(3);

    // 2. Departamento: columnas, @Unique, @Check y FK RESTRICT
    const deptoCols = storage.columns.filter((c) => c.target === Departamento);
    expect(deptoCols.map((c) => c.propertyName)).toEqual([
      'id',
      'nombre',
      'pais_id',
      'codigo_aplicacion',
      'codigo_oficial',
      'tipo',
    ]);
    expect(
      deptoCols.find((c) => c.propertyName === 'pais_id')?.options,
    ).toMatchObject({
      type: 'int',
      unsigned: true,
      nullable: false,
    });
    expect(
      deptoCols.find((c) => c.propertyName === 'tipo')?.options,
    ).toMatchObject({
      type: 'varchar',
      length: 20,
      nullable: false,
      default: 'department',
    });

    const deptoUniques = storage.uniques
      .filter((u) => u.target === Departamento)
      .map((u) => ({ name: u.name, columns: u.columns }));
    expect(deptoUniques).toEqual(
      expect.arrayContaining([
        {
          name: 'uq_departamentos_pais_codigo_aplicacion',
          columns: ['pais_id', 'codigo_aplicacion'],
        },
        {
          name: 'uq_departamentos_pais_codigo_oficial',
          columns: ['pais_id', 'codigo_oficial'],
        },
      ]),
    );
    expect(deptoUniques).toHaveLength(2);

    const deptoChecks = storage.checks.filter(
      (chk) => chk.target === Departamento,
    );
    expect(deptoChecks).toHaveLength(1);
    expect(deptoChecks[0].name).toBe('chk_departamentos_tipo');
    expect(deptoChecks[0].expression).toBe(
      "`tipo` IN ('department', 'capital')",
    );

    const deptoRel = storage.relations.find(
      (r) => r.target === Departamento && r.propertyName === 'pais',
    );
    expect(deptoRel?.options.onDelete).toBe('RESTRICT');
    expect(deptoRel?.options.onUpdate).toBe('RESTRICT');

    // 3. Ciudad: columnas, @Unique y FK RESTRICT
    const ciudadCols = storage.columns.filter((c) => c.target === Ciudad);
    expect(ciudadCols.map((c) => c.propertyName)).toEqual([
      'id',
      'nombre',
      'departamento_id',
      'codigo_aplicacion',
      'codigo_oficial',
    ]);
    expect(
      ciudadCols.find((c) => c.propertyName === 'departamento_id')?.options,
    ).toMatchObject({
      type: 'int',
      unsigned: true,
      nullable: false,
    });

    const ciudadUniques = storage.uniques
      .filter((u) => u.target === Ciudad)
      .map((u) => ({ name: u.name, columns: u.columns }));
    expect(ciudadUniques).toEqual(
      expect.arrayContaining([
        {
          name: 'uq_ciudades_departamento_codigo_aplicacion',
          columns: ['departamento_id', 'codigo_aplicacion'],
        },
        {
          name: 'uq_ciudades_departamento_codigo_oficial',
          columns: ['departamento_id', 'codigo_oficial'],
        },
      ]),
    );
    expect(ciudadUniques).toHaveLength(2);

    const ciudadRel = storage.relations.find(
      (r) => r.target === Ciudad && r.propertyName === 'departamento',
    );
    expect(ciudadRel?.options.onDelete).toBe('RESTRICT');
    expect(ciudadRel?.options.onUpdate).toBe('RESTRICT');

    // Coherencia entre metadata offline y DDL de L1 + helper 02
    const l1Runner = createGeographicMockRunner();
    await new IdentityLegacyBaseline1800000000001().up(l1Runner.runner);
    const g02Runner = createGeographicMockRunner();
    await upGeographicKeys(g02Runner.runner);
    const combinedDdl = [...l1Runner.queries, ...g02Runner.queries].join('\n');

    for (const uq of [...paisUniques, ...deptoUniques, ...ciudadUniques]) {
      const colsSql = (uq.columns as string[])
        .map((c) => `\`${c}\``)
        .join(', ');
      expect(combinedDdl).toContain(`UNIQUE KEY \`${uq.name}\` (${colsSql})`);
    }
    expect(combinedDdl).toContain(
      `CONSTRAINT \`${deptoChecks[0].name}\` CHECK (${deptoChecks[0].expression})`,
    );
  });

  it('exporta únicamente funciones helper y constantes, sin clases MigrationInterface registrables ni autoarranque', () => {
    for (const exported of Object.values(GeographicPartModule)) {
      if (typeof exported === 'function') {
        expect(exported.prototype?.up).toBeUndefined();
        expect(exported.prototype?.down).toBeUndefined();
      }
    }
  });

  it('ejecuta preflight de las tres tablas vacías antes del primer ALTER en upGeographicKeys y aplica claves/UNIQUE/CHECK en orden paises -> departamentos -> ciudades', async () => {
    const { runner, queries } = createGeographicMockRunner();

    await upGeographicKeys(runner);

    expect(queries).toHaveLength(6);
    expect(queries.slice(0, 3)).toEqual([
      'SELECT COUNT(*) AS row_count FROM `paises`',
      'SELECT COUNT(*) AS row_count FROM `departamentos`',
      'SELECT COUNT(*) AS row_count FROM `ciudades`',
    ]);

    expect(queries[3]).toContain('ALTER TABLE `paises`');
    expect(queries[3]).toContain(
      'ADD COLUMN `codigo_aplicacion` varchar(64) NOT NULL AFTER `nombre`',
    );
    expect(queries[3]).toContain(
      'ADD COLUMN `codigo_oficial` varchar(32) NULL DEFAULT NULL AFTER `codigo_aplicacion`',
    );
    expect(queries[3]).toContain(
      'ADD UNIQUE KEY `uq_paises_codigo_aplicacion` (`codigo_aplicacion`)',
    );
    expect(queries[3]).toContain(
      'ADD UNIQUE KEY `uq_paises_codigo_oficial` (`codigo_oficial`)',
    );

    expect(queries[4]).toContain('ALTER TABLE `departamentos`');
    expect(queries[4]).toContain(
      "ADD COLUMN `tipo` varchar(20) NOT NULL DEFAULT 'department' AFTER `codigo_oficial`",
    );
    expect(queries[4]).toContain(
      'ADD UNIQUE KEY `uq_departamentos_pais_codigo_aplicacion` (`pais_id`, `codigo_aplicacion`)',
    );
    expect(queries[4]).toContain(
      'ADD UNIQUE KEY `uq_departamentos_pais_codigo_oficial` (`pais_id`, `codigo_oficial`)',
    );
    expect(queries[4]).toContain(
      "ADD CONSTRAINT `chk_departamentos_tipo` CHECK (`tipo` IN ('department', 'capital'))",
    );

    expect(queries[5]).toContain('ALTER TABLE `ciudades`');
    expect(queries[5]).toContain(
      'ADD UNIQUE KEY `uq_ciudades_departamento_codigo_aplicacion` (`departamento_id`, `codigo_aplicacion`)',
    );
    expect(queries[5]).toContain(
      'ADD UNIQUE KEY `uq_ciudades_departamento_codigo_oficial` (`departamento_id`, `codigo_oficial`)',
    );
  });

  it('aborta antes del primer ALTER en upGeographicKeys y downGeographicKeys si alguna tabla geográfica contiene filas', async () => {
    const nonEmptyUp = createGeographicMockRunner({
      paises: 0,
      departamentos: 1,
    });
    await expect(upGeographicKeys(nonEmptyUp.runner)).rejects.toThrow(
      /departamentos.*contiene 1 fila/i,
    );
    expect(nonEmptyUp.queries).toEqual([
      'SELECT COUNT(*) AS row_count FROM `paises`',
      'SELECT COUNT(*) AS row_count FROM `departamentos`',
    ]);

    const nonEmptyDown = createGeographicMockRunner({
      ciudades: 4,
    });
    await expect(downGeographicKeys(nonEmptyDown.runner)).rejects.toThrow(
      /ciudades.*contiene 4 fila/i,
    );
    expect(nonEmptyDown.queries).toEqual([
      'SELECT COUNT(*) AS row_count FROM `ciudades`',
    ]);
  });

  it('revierte con downGeographicKeys en orden inverso ciudades -> departamentos -> paises sobre tablas vacías y mantiene el registro ejecutable INCOMPLETE', async () => {
    const { runner, queries } = createGeographicMockRunner();

    await downGeographicKeys(runner);

    expect(queries).toHaveLength(6);
    expect(queries.slice(0, 3)).toEqual([
      'SELECT COUNT(*) AS row_count FROM `ciudades`',
      'SELECT COUNT(*) AS row_count FROM `departamentos`',
      'SELECT COUNT(*) AS row_count FROM `paises`',
    ]);
    expect(queries[3]).toContain('ALTER TABLE `ciudades`');
    expect(queries[4]).toContain('ALTER TABLE `departamentos`');
    expect(queries[4]).toContain('DROP CHECK `chk_departamentos_tipo`');
    expect(queries[5]).toContain('ALTER TABLE `paises`');

    expect(BASELINE_REGISTRY_STATUS).toBe('INCOMPLETE');
    expect(() => getExecutableBaselineRegistry()).toThrow(/status=INCOMPLETE/i);
  });
});
