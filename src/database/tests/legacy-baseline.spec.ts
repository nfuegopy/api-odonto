import type { QueryRunner } from 'typeorm';
import {
  BASELINE_REGISTRY_STATUS,
  getExecutableBaselineRegistry,
} from '../baseline.registry';
import { IdentityLegacyBaseline1800000000001 } from '../migrations/1800000000001-IdentityLegacyBaseline';

function createCapturingQueryRunner(): {
  runner: QueryRunner;
  queries: string[];
} {
  const queries: string[] = [];
  const runner = {
    query: jest.fn(async (sql: string) => {
      queries.push(sql);
      return undefined;
    }),
  } as unknown as QueryRunner;

  return { runner, queries };
}

describe('OD-006-G02a — Migración 01 parcial (geografía legacy: paises -> departamentos -> ciudades)', () => {
  it('declara nombre exacto de migración 01 y alcance parcial G02a mientras el registro ejecutable sigue INCOMPLETE', () => {
    const migration = new IdentityLegacyBaseline1800000000001();

    expect(migration.name).toBe('IdentityLegacyBaseline1800000000001');
    expect(IdentityLegacyBaseline1800000000001.SECTION_STATUS).toBe(
      'PARTIAL_G02A_GEOGRAPHY_ONLY',
    );
    expect(BASELINE_REGISTRY_STATUS).toBe('INCOMPLETE');
    expect(() => getExecutableBaselineRegistry()).toThrow(
      /status=INCOMPLETE/i,
    );
  });

  it('ejecuta up() en orden estricto paises -> departamentos -> ciudades con tipos int unsigned, nulabilidad y FKs RESTRICT fieles a las entidades legacy', async () => {
    const migration = new IdentityLegacyBaseline1800000000001();
    const { runner, queries } = createCapturingQueryRunner();

    await migration.up(runner);

    expect(queries).toHaveLength(3);

    const [paisesSql, departamentosSql, ciudadesSql] = queries;

    // 1. paises
    expect(paisesSql).toContain('CREATE TABLE `paises`');
    expect(paisesSql).toContain('`id` int unsigned NOT NULL AUTO_INCREMENT');
    expect(paisesSql).toContain('`nombre` varchar(100) NOT NULL');
    expect(paisesSql).toContain('PRIMARY KEY (`id`)');
    expect(paisesSql).toContain('UNIQUE KEY `uq_paises_nombre` (`nombre`)');
    expect(paisesSql).toContain('ENGINE=InnoDB DEFAULT CHARSET=utf8mb4');

    // 2. departamentos
    expect(departamentosSql).toContain('CREATE TABLE `departamentos`');
    expect(departamentosSql).toContain(
      '`id` int unsigned NOT NULL AUTO_INCREMENT',
    );
    expect(departamentosSql).toContain('`nombre` varchar(100) NOT NULL');
    expect(departamentosSql).toContain('`pais_id` int unsigned NOT NULL');
    expect(departamentosSql).not.toContain('UNIQUE KEY');
    expect(departamentosSql).toContain(
      'CONSTRAINT `fk_departamentos_pais_id` FOREIGN KEY (`pais_id`) REFERENCES `paises` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT',
    );

    // 3. ciudades
    expect(ciudadesSql).toContain('CREATE TABLE `ciudades`');
    expect(ciudadesSql).toContain('`id` int unsigned NOT NULL AUTO_INCREMENT');
    expect(ciudadesSql).toContain('`nombre` varchar(100) NOT NULL');
    expect(ciudadesSql).toContain('`departamento_id` int unsigned NOT NULL');
    expect(ciudadesSql).not.toContain('UNIQUE KEY');
    expect(ciudadesSql).toContain(
      'CONSTRAINT `fk_ciudades_departamento_id` FOREIGN KEY (`departamento_id`) REFERENCES `departamentos` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT',
    );
  });

  it('no adelanta columnas de la migración 02 ni incluye INSERT, seeds ni tablas pendientes de G02b/G02c', async () => {
    const migration = new IdentityLegacyBaseline1800000000001();
    const { runner, queries } = createCapturingQueryRunner();

    await migration.up(runner);
    const combinedSql = queries.join('\n');

    expect(combinedSql).not.toMatch(/codigo_aplicacion|codigo_oficial|capital/i);
    expect(combinedSql).not.toMatch(/\bINSERT\b|\bSEED\b|\bFOREIGN_KEY_CHECKS\b/i);
    expect(combinedSql).not.toMatch(
      /tipos_documento|personas|persona_documentos|roles|usuarios|refresh_tokens|password_reset_tokens|clinics/i,
    );
  });

  it('ejecuta down() en orden inverso ciudades -> departamentos -> paises sin desactivar FOREIGN_KEY_CHECKS', async () => {
    const migration = new IdentityLegacyBaseline1800000000001();
    const { runner, queries } = createCapturingQueryRunner();

    await migration.down(runner);

    expect(queries).toEqual([
      'DROP TABLE `ciudades`',
      'DROP TABLE `departamentos`',
      'DROP TABLE `paises`',
    ]);
  });
});
