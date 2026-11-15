# Preview SQL parcial — migración 01 / G02a+b

**NO EJECUTAR. Referencia documental parcial, derivada y no verificada en MySQL ni producción.** Los bloques SQL son ilustraciones en Markdown, no un script independiente. No representan la baseline final ni autorizan mutaciones.

Origen: sistema-odontologico/api/src/database/migrations/1800000000001-IdentityLegacyBaseline.ts, clase IdentityLegacyBaseline1800000000001.

SHA-256 revisado: `4EE98585366E5FD5E4E393E1208E34E5D310282AA29946D3AF475BE2790A20CF`.

Procedencia: **reconstrucción documental manual del SQL literal revisado**, con terminadores punto y coma añadidos para legibilidad. No es salida del generador TypeORM/driver ni una captura automática. Alcance: seis CREATE TABLE G02a+b; ninguna columna nueva de 02, ningún dato de Paraguay/Asunción insertado. `ciudades` conserva semántica de distrito oficial; aquí reproduce solo la estructura legacy.

## Estructura up parcial

```sql
-- PREVIEW DOCUMENTAL PARCIAL. NO EJECUTAR.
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
  CONSTRAINT `fk_departamentos_pais_id`
    FOREIGN KEY (`pais_id`) REFERENCES `paises` (`id`)
    ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `ciudades` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `nombre` varchar(100) NOT NULL,
  `departamento_id` int unsigned NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_ciudades_departamento_id` (`departamento_id`),
  CONSTRAINT `fk_ciudades_departamento_id`
    FOREIGN KEY (`departamento_id`) REFERENCES `departamentos` (`id`)
    ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

Adiciones G02b después de las tres tablas geográficas anteriores:

```sql
-- PREVIEW DOCUMENTAL PARCIAL. NO EJECUTAR.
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
  CONSTRAINT `fk_personas_ciudad_id` FOREIGN KEY (`ciudad_id`)
    REFERENCES `ciudades` (`id`) ON DELETE SET NULL ON UPDATE RESTRICT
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
  CONSTRAINT `fk_persona_documentos_persona_id` FOREIGN KEY (`persona_id`)
    REFERENCES `personas` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT `fk_persona_documentos_tipo_documento_id` FOREIGN KEY (`tipo_documento_id`)
    REFERENCES `tipos_documento` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

PK de cada tabla: id int unsigned autoincremental. Las FK e índices están explícitos. UNIQUE no primarias: paises.nombre y tipos_documento.nombre/codigo; no UNIQUE(numero) de documento. No hay CHECK en esta sección. Charset/collation son explícitos en la migración, no inferidos de decoradores. Nombres descriptivos ya aceptados; coherencia final con naming de metadata pendiente antes de DB1.

## Reversión y límites

Down revisado por inspección/captura mock: persona_documentos→personas→tipos_documento→ciudades→departamentos→paises, sin FOREIGN_KEY_CHECKS=0. No se reproduce como bloque DROP ejecutable. Reversibilidad real y aceptación sintáctica/semántica del DDL pendientes de pruebas MySQL autorizadas; DDL no tiene rollback transaccional general.

Faltan G02c (roles/usuarios/tokens) y migraciones 02–08. Registro INCOMPLETE, factory bloqueada, UTC pool pendiente y DB1 sin autorización. Actualizar este preview desde la siguiente migración revisada, no anticipar columnas ni mantenerlo como otro esquema.
