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

describe('OD-006-G02a+b+c — Migración 01 completa en código (baseline legacy intermedia de 10 tablas)', () => {
  it('declara nombre exacto de migración 01 y estado completo en código mientras el registro ejecutable sigue INCOMPLETE', () => {
    const migration = new IdentityLegacyBaseline1800000000001();

    expect(migration.name).toBe('IdentityLegacyBaseline1800000000001');
    expect(IdentityLegacyBaseline1800000000001.SECTION_STATUS).toBe(
      'COMPLETE_MIGRATION_01_LEGACY_INTERMEDIATE_CODE_ONLY',
    );
    expect(BASELINE_REGISTRY_STATUS).toBe('INCOMPLETE');
    expect(() => getExecutableBaselineRegistry()).toThrow(
      /status=INCOMPLETE/i,
    );
  });

  it('ejecuta up() en orden estricto de las diez tablas con tipos, defaults, comments, UQ/FK exactos e índices explícitos', async () => {
    const migration = new IdentityLegacyBaseline1800000000001();
    const { runner, queries } = createCapturingQueryRunner();

    await migration.up(runner);

    expect(queries).toHaveLength(10);

    const [
      paisesSql,
      departamentosSql,
      ciudadesSql,
      tiposDocumentoSql,
      personasSql,
      personaDocumentosSql,
      rolesSql,
      usuariosSql,
      refreshTokensSql,
      passwordResetTokensSql,
    ] = queries;

    // 1. paises (G02a preservado)
    expect(paisesSql).toContain('CREATE TABLE `paises`');
    expect(paisesSql).toContain('`id` int unsigned NOT NULL AUTO_INCREMENT');
    expect(paisesSql).toContain('`nombre` varchar(100) NOT NULL');
    expect(paisesSql).toContain('PRIMARY KEY (`id`)');
    expect(paisesSql).toContain('UNIQUE KEY `uq_paises_nombre` (`nombre`)');
    expect(paisesSql).toContain(
      'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
    );

    // 2. departamentos (G02a preservado)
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

    // 3. ciudades (G02a preservado)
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

    // 4. tipos_documento (G02b preservado)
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

    // 5. personas (G02b preservado)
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

    // 6. persona_documentos (G02b preservado)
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

    // 7. roles (G02c)
    expect(rolesSql).toContain('CREATE TABLE `roles`');
    expect(rolesSql).toContain('`id` int unsigned NOT NULL AUTO_INCREMENT');
    expect(rolesSql).toContain('`nombre` varchar(50) NOT NULL');
    expect(rolesSql).toContain('`descripcion` text NULL');
    expect(rolesSql).toContain('PRIMARY KEY (`id`)');
    expect(rolesSql).toContain(
      'UNIQUE KEY `UQ_a5be7aa67e759e347b1c6464e10` (`nombre`)',
    );
    expect(rolesSql).toContain(
      'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
    );

    // 8. usuarios (G02c)
    expect(usuariosSql).toContain('CREATE TABLE `usuarios`');
    expect(usuariosSql).toContain('`id` int unsigned NOT NULL AUTO_INCREMENT');
    expect(usuariosSql).toContain('`email` varchar(255) NOT NULL');
    expect(usuariosSql).toContain('`password` varchar(255) NOT NULL');
    expect(usuariosSql).toContain('`persona_id` int unsigned NOT NULL');
    expect(usuariosSql).toContain('`rol_id` int unsigned NOT NULL');
    expect(usuariosSql).toContain(
      '`fecha_creacion` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP',
    );
    expect(usuariosSql).toContain('`activo` tinyint NOT NULL DEFAULT 1');
    expect(usuariosSql).toContain(
      "`es_temporal` tinyint NOT NULL DEFAULT 0 COMMENT 'Indica si el usuario fue creado automáticamente durante una cotización rápida'",
    );
    expect(usuariosSql).toContain(
      'UNIQUE KEY `UQ_446adfc18b35418aac32ae0b7b5` (`email`)',
    );
    expect(usuariosSql).toContain(
      'KEY `idx_usuarios_persona_id` (`persona_id`)',
    );
    expect(usuariosSql).toContain('KEY `idx_usuarios_rol_id` (`rol_id`)');
    expect(usuariosSql).toContain(
      'CONSTRAINT `FK_899199fd151861c079720cc508f` FOREIGN KEY (`persona_id`) REFERENCES `personas` (`id`) ON DELETE NO ACTION ON UPDATE NO ACTION',
    );
    expect(usuariosSql).toContain(
      'CONSTRAINT `FK_9e519760a660751f4fa21453d3e` FOREIGN KEY (`rol_id`) REFERENCES `roles` (`id`) ON DELETE NO ACTION ON UPDATE NO ACTION',
    );
    expect(usuariosSql).not.toMatch(/account_status|email_verified_at|\bCHECK\b/i);

    // 9. refresh_tokens (G02c)
    expect(refreshTokensSql).toContain('CREATE TABLE `refresh_tokens`');
    expect(refreshTokensSql).toContain(
      '`id` int unsigned NOT NULL AUTO_INCREMENT',
    );
    expect(refreshTokensSql).toContain('`usuario_id` int unsigned NOT NULL');
    expect(refreshTokensSql).toContain('`token` varchar(64) NOT NULL');
    expect(refreshTokensSql).toContain('`expira_en` timestamp NOT NULL');
    expect(refreshTokensSql).not.toMatch(/`expira_en`\s+timestamp[^,]*DEFAULT/i);
    expect(refreshTokensSql).toContain('`revocado` tinyint NOT NULL DEFAULT 0');
    expect(refreshTokensSql).toContain(
      '`created_at` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)',
    );
    expect(refreshTokensSql).not.toMatch(/ON UPDATE CURRENT_TIMESTAMP/i);
    expect(refreshTokensSql).toContain(
      'UNIQUE KEY `UQ_4542dd2f38a61354a040ba9fd57` (`token`)',
    );
    expect(refreshTokensSql).toContain(
      'KEY `idx_refresh_tokens_usuario_id` (`usuario_id`)',
    );
    expect(refreshTokensSql).toContain(
      'CONSTRAINT `FK_c8349fdadc1bc791125bdd8c855` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE ON UPDATE NO ACTION',
    );

    // 10. password_reset_tokens (G02c)
    expect(passwordResetTokensSql).toContain(
      'CREATE TABLE `password_reset_tokens`',
    );
    expect(passwordResetTokensSql).toContain(
      '`id` int unsigned NOT NULL AUTO_INCREMENT',
    );
    expect(passwordResetTokensSql).toContain(
      '`usuario_id` int unsigned NOT NULL',
    );
    expect(passwordResetTokensSql).toContain('`token` varchar(64) NOT NULL');
    expect(passwordResetTokensSql).toContain('`expira_en` timestamp NOT NULL');
    expect(passwordResetTokensSql).not.toMatch(
      /`expira_en`\s+timestamp[^,]*DEFAULT/i,
    );
    expect(passwordResetTokensSql).toContain(
      '`usado` tinyint NOT NULL DEFAULT 0',
    );
    expect(passwordResetTokensSql).toContain(
      '`created_at` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)',
    );
    expect(passwordResetTokensSql).not.toMatch(/ON UPDATE CURRENT_TIMESTAMP/i);
    expect(passwordResetTokensSql).toContain(
      'UNIQUE KEY `UQ_ab673f0e63eac966762155508ee` (`token`)',
    );
    expect(passwordResetTokensSql).toContain(
      'KEY `idx_password_reset_tokens_usuario_id` (`usuario_id`)',
    );
    expect(passwordResetTokensSql).toContain(
      'CONSTRAINT `FK_115e409c8f4f906792458ca4e81` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE ON UPDATE NO ACTION',
    );
  });

  it('no adelanta columnas/tablas de migraciones 02-08 ni incluye INSERT, seeds ni FOREIGN_KEY_CHECKS', async () => {
    const migration = new IdentityLegacyBaseline1800000000001();
    const { runner, queries } = createCapturingQueryRunner();

    await migration.up(runner);
    const combinedSql = queries.join('\n');

    expect(combinedSql).not.toMatch(
      /codigo_aplicacion|codigo_oficial|account_status|email_verified_at|email_normalized|token_hash|active_slot/i,
    );
    expect(combinedSql).not.toMatch(
      /\bINSERT\b|\bSEED\b|\bFOREIGN_KEY_CHECKS\b/i,
    );
    expect(combinedSql).not.toMatch(
      /\bclinics\b|\bclinic_roles\b|\bclinic_memberships\b|\bplatform_roles\b|\bemail_verification_tokens\b|\bsecurity_events\b/i,
    );
  });

  it('ejecuta down() en orden inverso de las diez tablas sin desactivar FOREIGN_KEY_CHECKS', async () => {
    const migration = new IdentityLegacyBaseline1800000000001();
    const { runner, queries } = createCapturingQueryRunner();

    await migration.down(runner);

    expect(queries).toHaveLength(10);
    expect(queries).toEqual([
      'DROP TABLE `password_reset_tokens`',
      'DROP TABLE `refresh_tokens`',
      'DROP TABLE `usuarios`',
      'DROP TABLE `roles`',
      'DROP TABLE `persona_documentos`',
      'DROP TABLE `personas`',
      'DROP TABLE `tipos_documento`',
      'DROP TABLE `ciudades`',
      'DROP TABLE `departamentos`',
      'DROP TABLE `paises`',
    ]);
  });
});
