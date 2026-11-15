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

describe('OD-006-G02a+b — Migración 01 parcial (geografía + tipos_documento + personas + persona_documentos)', () => {
  it('declara nombre exacto de migración 01 y alcance parcial G02a+b mientras el registro ejecutable sigue INCOMPLETE', () => {
    const migration = new IdentityLegacyBaseline1800000000001();

    expect(migration.name).toBe('IdentityLegacyBaseline1800000000001');
    expect(IdentityLegacyBaseline1800000000001.SECTION_STATUS).toBe(
      'PARTIAL_G02A_G02B_GEOGRAPHY_AND_PERSONS',
    );
    expect(BASELINE_REGISTRY_STATUS).toBe('INCOMPLETE');
    expect(() => getExecutableBaselineRegistry()).toThrow(
      /status=INCOMPLETE/i,
    );
  });

  it('ejecuta up() en orden estricto de las seis tablas (paises -> departamentos -> ciudades -> tipos_documento -> personas -> persona_documentos) con tipos, nulabilidad, UNIQUE, índices y FKs exactos', async () => {
    const migration = new IdentityLegacyBaseline1800000000001();
    const { runner, queries } = createCapturingQueryRunner();

    await migration.up(runner);

    expect(queries).toHaveLength(6);

    const [
      paisesSql,
      departamentosSql,
      ciudadesSql,
      tiposDocumentoSql,
      personasSql,
      personaDocumentosSql,
    ] = queries;

    // 1. paises
    expect(paisesSql).toContain('CREATE TABLE `paises`');
    expect(paisesSql).toContain('`id` int unsigned NOT NULL AUTO_INCREMENT');
    expect(paisesSql).toContain('`nombre` varchar(100) NOT NULL');
    expect(paisesSql).toContain('PRIMARY KEY (`id`)');
    expect(paisesSql).toContain('UNIQUE KEY `uq_paises_nombre` (`nombre`)');
    expect(paisesSql).toContain(
      'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
    );

    // 2. departamentos
    expect(departamentosSql).toContain('CREATE TABLE `departamentos`');
    expect(departamentosSql).toContain(
      '`id` int unsigned NOT NULL AUTO_INCREMENT',
    );
    expect(departamentosSql).toContain('`nombre` varchar(100) NOT NULL');
    expect(departamentosSql).toContain('`pais_id` int unsigned NOT NULL');
    expect(departamentosSql).not.toContain('UNIQUE KEY');
    expect(departamentosSql).toContain(
      'KEY `idx_departamentos_pais_id` (`pais_id`)',
    );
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
      'KEY `idx_ciudades_departamento_id` (`departamento_id`)',
    );
    expect(ciudadesSql).toContain(
      'CONSTRAINT `fk_ciudades_departamento_id` FOREIGN KEY (`departamento_id`) REFERENCES `departamentos` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT',
    );

    // 4. tipos_documento
    expect(tiposDocumentoSql).toContain('CREATE TABLE `tipos_documento`');
    expect(tiposDocumentoSql).toContain(
      '`id` int unsigned NOT NULL AUTO_INCREMENT',
    );
    expect(tiposDocumentoSql).toContain('`nombre` varchar(100) NOT NULL');
    expect(tiposDocumentoSql).toContain('`codigo` varchar(10) NOT NULL');
    expect(tiposDocumentoSql).toContain('PRIMARY KEY (`id`)');
    expect(tiposDocumentoSql).toContain(
      'UNIQUE KEY `uq_tipos_documento_nombre` (`nombre`)',
    );
    expect(tiposDocumentoSql).toContain(
      'UNIQUE KEY `uq_tipos_documento_codigo` (`codigo`)',
    );
    expect(tiposDocumentoSql).toContain(
      'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
    );

    // 5. personas
    expect(personasSql).toContain('CREATE TABLE `personas`');
    expect(personasSql).toContain('`id` int unsigned NOT NULL AUTO_INCREMENT');
    expect(personasSql).toContain('`nombre` varchar(100) NOT NULL');
    expect(personasSql).toContain('`apellido` varchar(100) NOT NULL');
    expect(personasSql).toContain('`telefono` varchar(20) NULL');
    expect(personasSql).toContain('`direccion` varchar(255) NULL');
    expect(personasSql).toContain('`ciudad_id` int unsigned NULL');
    expect(personasSql).toContain('KEY `idx_personas_ciudad_id` (`ciudad_id`)');
    expect(personasSql).toContain(
      'CONSTRAINT `fk_personas_ciudad_id` FOREIGN KEY (`ciudad_id`) REFERENCES `ciudades` (`id`) ON DELETE SET NULL ON UPDATE RESTRICT',
    );
    expect(personasSql).not.toMatch(/\bCHECK\b/i);
    expect(personasSql).toContain(
      'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
    );

    // 6. persona_documentos
    expect(personaDocumentosSql).toContain('CREATE TABLE `persona_documentos`');
    expect(personaDocumentosSql).toContain(
      '`id` int unsigned NOT NULL AUTO_INCREMENT',
    );
    expect(personaDocumentosSql).toContain('`numero` varchar(50) NOT NULL');
    expect(personaDocumentosSql).toContain('`fecha_vencimiento` date NULL');
    expect(personaDocumentosSql).toContain(
      '`persona_id` int unsigned NOT NULL',
    );
    expect(personaDocumentosSql).toContain(
      '`tipo_documento_id` int unsigned NOT NULL',
    );
    expect(personaDocumentosSql).not.toContain('UNIQUE KEY');
    expect(personaDocumentosSql).toContain(
      'KEY `idx_persona_documentos_persona_id` (`persona_id`)',
    );
    expect(personaDocumentosSql).toContain(
      'KEY `idx_persona_documentos_tipo_documento_id` (`tipo_documento_id`)',
    );
    expect(personaDocumentosSql).toContain(
      'CONSTRAINT `fk_persona_documentos_persona_id` FOREIGN KEY (`persona_id`) REFERENCES `personas` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT',
    );
    expect(personaDocumentosSql).toContain(
      'CONSTRAINT `fk_persona_documentos_tipo_documento_id` FOREIGN KEY (`tipo_documento_id`) REFERENCES `tipos_documento` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT',
    );
    expect(personaDocumentosSql).toContain(
      'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
    );
  });

  it('no adelanta columnas de la migración 02 ni incluye INSERT, seeds ni tablas pendientes de G02c', async () => {
    const migration = new IdentityLegacyBaseline1800000000001();
    const { runner, queries } = createCapturingQueryRunner();

    await migration.up(runner);
    const combinedSql = queries.join('\n');

    expect(combinedSql).not.toMatch(/codigo_aplicacion|codigo_oficial|capital/i);
    expect(combinedSql).not.toMatch(
      /\bINSERT\b|\bSEED\b|\bFOREIGN_KEY_CHECKS\b/i,
    );
    expect(combinedSql).not.toMatch(
      /\broles\b|\busuarios\b|\brefresh_tokens\b|\bpassword_reset_tokens\b|\bclinics\b/i,
    );
  });

  it('ejecuta down() en orden inverso de las seis tablas (persona_documentos -> personas -> tipos_documento -> ciudades -> departamentos -> paises) sin desactivar FOREIGN_KEY_CHECKS', async () => {
    const migration = new IdentityLegacyBaseline1800000000001();
    const { runner, queries } = createCapturingQueryRunner();

    await migration.down(runner);

    expect(queries).toEqual([
      'DROP TABLE `persona_documentos`',
      'DROP TABLE `personas`',
      'DROP TABLE `tipos_documento`',
      'DROP TABLE `ciudades`',
      'DROP TABLE `departamentos`',
      'DROP TABLE `paises`',
    ]);
  });
});
