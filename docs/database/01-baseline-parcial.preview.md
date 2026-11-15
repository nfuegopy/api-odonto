# Preview SQL derivado — migración 01 / L1

**NO EJECUTAR. Documento derivado, no script independiente ni SQL de producción verificado.**

L1 completo en código legacy: diez tablas. La baseline OD-006 integral sigue incompleta (02–08), registro INCOMPLETE y factory bloqueada; UTC pool y DB1 pendientes.

Origen: sistema-odontologico/api/src/database/migrations/1800000000001-IdentityLegacyBaseline.ts.

SHA-256 revisado: C184F76718066C25D3CD8B62828C63CB4E5BCC813BC64A365CA80EF756FAA926.

Procedencia actual: captura exacta de los argumentos SQL literales de up() mediante QueryRunner mock en memoria, tras transpilación local TypeScript; sin importar driver ni abrir conexiones. Se agregan punto y coma únicamente como separadores documentales. No es SQL generado por schema-builder TypeORM, ni DDL validado/ejecutado en MySQL. Las versiones anteriores eran reconstrucciones manuales; no mantener este documento por separado de la migración.

## CREATE TABLE capturados

```sql
-- PREVIEW DOCUMENTAL. NO EJECUTAR.
CREATE TABLE `paises` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `nombre` varchar(100) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_paises_nombre` (`nombre`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `departamentos` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `nombre` varchar(100) NOT NULL,
  `pais_id` int unsigned NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_departamentos_pais_id` (`pais_id`),
  CONSTRAINT `fk_departamentos_pais_id` FOREIGN KEY (`pais_id`) REFERENCES `paises` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `ciudades` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `nombre` varchar(100) NOT NULL,
  `departamento_id` int unsigned NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_ciudades_departamento_id` (`departamento_id`),
  CONSTRAINT `fk_ciudades_departamento_id` FOREIGN KEY (`departamento_id`) REFERENCES `departamentos` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `tipos_documento` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `nombre` varchar(100) NOT NULL,
  `codigo` varchar(10) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_tipos_documento_nombre` (`nombre`),
  UNIQUE KEY `uq_tipos_documento_codigo` (`codigo`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `personas` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `nombre` varchar(100) NOT NULL,
  `apellido` varchar(100) NOT NULL,
  `telefono` varchar(20) NULL,
  `direccion` varchar(255) NULL,
  `ciudad_id` int unsigned NULL,
  PRIMARY KEY (`id`),
  KEY `idx_personas_ciudad_id` (`ciudad_id`),
  CONSTRAINT `fk_personas_ciudad_id` FOREIGN KEY (`ciudad_id`) REFERENCES `ciudades` (`id`) ON DELETE SET NULL ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `persona_documentos` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `numero` varchar(50) NOT NULL,
  `fecha_vencimiento` date NULL,
  `persona_id` int unsigned NOT NULL,
  `tipo_documento_id` int unsigned NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_persona_documentos_persona_id` (`persona_id`),
  KEY `idx_persona_documentos_tipo_documento_id` (`tipo_documento_id`),
  CONSTRAINT `fk_persona_documentos_persona_id` FOREIGN KEY (`persona_id`) REFERENCES `personas` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT `fk_persona_documentos_tipo_documento_id` FOREIGN KEY (`tipo_documento_id`) REFERENCES `tipos_documento` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `roles` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `nombre` varchar(50) NOT NULL,
  `descripcion` text NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `UQ_a5be7aa67e759e347b1c6464e10` (`nombre`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `usuarios` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `email` varchar(255) NOT NULL,
  `password` varchar(255) NOT NULL,
  `persona_id` int unsigned NOT NULL,
  `rol_id` int unsigned NOT NULL,
  `fecha_creacion` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `activo` tinyint NOT NULL DEFAULT 1,
  `es_temporal` tinyint NOT NULL DEFAULT 0 COMMENT 'Indica si el usuario fue creado automáticamente durante una cotización rápida',
  PRIMARY KEY (`id`),
  UNIQUE KEY `UQ_446adfc18b35418aac32ae0b7b5` (`email`),
  KEY `idx_usuarios_persona_id` (`persona_id`),
  KEY `idx_usuarios_rol_id` (`rol_id`),
  CONSTRAINT `FK_899199fd151861c079720cc508f` FOREIGN KEY (`persona_id`) REFERENCES `personas` (`id`) ON DELETE NO ACTION ON UPDATE NO ACTION,
  CONSTRAINT `FK_9e519760a660751f4fa21453d3e` FOREIGN KEY (`rol_id`) REFERENCES `roles` (`id`) ON DELETE NO ACTION ON UPDATE NO ACTION
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `refresh_tokens` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `usuario_id` int unsigned NOT NULL,
  `token` varchar(64) NOT NULL,
  `expira_en` timestamp NOT NULL,
  `revocado` tinyint NOT NULL DEFAULT 0,
  `created_at` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `UQ_4542dd2f38a61354a040ba9fd57` (`token`),
  KEY `idx_refresh_tokens_usuario_id` (`usuario_id`),
  CONSTRAINT `FK_c8349fdadc1bc791125bdd8c855` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE ON UPDATE NO ACTION
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `password_reset_tokens` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `usuario_id` int unsigned NOT NULL,
  `token` varchar(64) NOT NULL,
  `expira_en` timestamp NOT NULL,
  `usado` tinyint NOT NULL DEFAULT 0,
  `created_at` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`id`),
  UNIQUE KEY `UQ_ab673f0e63eac966762155508ee` (`token`),
  KEY `idx_password_reset_tokens_usuario_id` (`usuario_id`),
  CONSTRAINT `FK_115e409c8f4f906792458ca4e81` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE ON UPDATE NO ACTION
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

## Reversión y límites

Orden down capturado (no ejecutado): password_reset_tokens → refresh_tokens → usuarios → roles → persona_documentos → personas → tipos_documento → ciudades → departamentos → paises.

PK/FK int unsigned; índices, nombres de constraints, nulabilidad, defaults y COMMENT están reflejados literalmente arriba. Acciones NO ACTION de G02c preservan metadata legacy; los nombres descriptivos G02a/b siguen aceptados con reconciliación de metadata pendiente.

**Estado inseguro intermedio por compatibilidad legacy:** usuarios.activo DEFAULT 1 y tokens varchar(64) en claro. No hay INSERT, cuentas o tokens sembrados. No usar para autenticar ni emitir tokens. Migración 02 exige estado pending_email/default seguro y comprobaciones de verificación; 08 reemplaza plaintext por hash con sus consumidores adaptados. No habilitar servicios antes de probar esas compuertas.

TIMESTAMP convierte según sesión; explicit_defaults_for_timestamp y UTC requieren verificación futura autorizada. No prometer reversibilidad real ni rollback transaccional general de DDL por superar mocks.

Después de cada lote, regenerar/revisar esta captura desde la migración aceptada y actualizar hash. Nuevas migraciones ALTER requieren previews separados para distinguir estado 01 y esquema final.
