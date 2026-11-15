# Preview SQL parcial — migración 01 / G02a

**NO EJECUTAR. Referencia documental parcial, derivada y no verificada en MySQL ni producción.** Los bloques SQL son ilustraciones en Markdown, no un script independiente. No representan la baseline final ni autorizan mutaciones.

Origen: sistema-odontologico/api/src/database/migrations/1800000000001-IdentityLegacyBaseline.ts, clase IdentityLegacyBaseline1800000000001.

SHA-256 revisado: `15237B3E3AA267164BFBAFE53C85D7E52BD12C35D120BC98DE3589BE5C57B2EA`.

Procedencia: **reconstrucción documental manual del SQL literal revisado**, con terminadores punto y coma añadidos para legibilidad. No es salida del generador TypeORM/driver ni una captura automática. Alcance: tres CREATE TABLE de G02a; ninguna columna nueva de 02, ningún dato de Paraguay/Asunción insertado. `ciudades` conservará semántica de distrito oficial en etapas posteriores; aquí reproduce solo la estructura legacy.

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

PK de cada tabla: id int unsigned autoincremental. FKs e índices: departamentos.pais_id→paises.id; ciudades.departamento_id→departamentos.id; ambas NOT NULL/RESTRICT. Única restricción UNIQUE no primaria: paises.nombre; nombre de departamento/ciudad no es UNIQUE en G02a. No hay CHECK en esta sección. Charset/collation son explícitos en la migración, no inferidos de decoradores.

## Reversión y límites

Down revisado por inspección/captura mock: elimina ciudades, después departamentos, después paises, sin FOREIGN_KEY_CHECKS=0. No se reproduce como bloque DROP ejecutable. Su reversibilidad real y la aceptación sintáctica/semántica del DDL quedan pendientes de pruebas MySQL autorizadas; DDL no tiene rollback transaccional general.

Faltan G02b (tipos_documento/personas/persona_documentos), G02c (roles/usuarios/tokens) y migraciones 02–08. Registro INCOMPLETE, factory bloqueada, UTC pool pendiente y DB1 sin autorización. Actualizar este preview desde la siguiente migración revisada, no anticipar columnas ni mantenerlo como otro esquema.
