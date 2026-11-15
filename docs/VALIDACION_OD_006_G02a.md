# OD-006-G02a — aceptación parcial de migración 01

**PASS para sección geografía revisada sin conexión.** No se acepta baseline completa ni DDL ejecutado. P1 en ejecución; registro INCOMPLETE, factory bloqueada, UTC pool pendiente y DB1 sin autorización.

Codex revisó migración/test contra ticket G02a y las entidades actuales Pais/Departamento/Ciudad de la copia. PK y FKs int unsigned explícitas; id autoincremental PK, nombres varchar(100) NOT NULL. paises.nombre UNIQUE; departamentos/ciudades sin UNIQUE adicional inventado. Índices FK presentes. Relaciones NOT NULL y ON DELETE/UPDATE RESTRICT. UPDATE RESTRICT expresa la política C1; los decoradores geográficos no fijan una acción update distinta. InnoDB/utf8mb4/collation explícitos; no códigos/tipo capital ni CHECK propios de 02 anticipados.

Up contiene exactamente paises→departamentos→ciudades; down invierte orden sin desactivar FKs. Nombre/clase/timestamp y SECTION_STATUS parcial correctos. No datos/seeds/tablas de otros módulos. Reversibilidad comprobada por inspección y SQL capturado en mock, **no por ejecutar down en MySQL**. No se certifican sintaxis/constraints/collation de un servidor aún no conectado ni atomicidad DDL.

## Ejecución independiente

Desde sistema-odontologico/api:

`node node_modules/jest/bin/jest.js --runInBand --no-cache --runTestsByPath src/database/tests/legacy-baseline.spec.ts src/database/tests/config.spec.ts src/database/tests/registry.spec.ts`

Resultado: **3 suites PASS, 17/17 pruebas PASS, 0 fallos/snapshots, sin warnings emitidos; exit 0**, 1,172 s. Jest no informó número de aserciones. QueryRunner solo captura strings, ninguna consulta real. Las pruebas de registro/config mantienen getter/factory cerrados.

SHA-256:
- Migración 01: 15237B3E3AA267164BFBAFE53C85D7E52BD12C35D120BC98DE3589BE5C57B2EA.
- legacy-baseline.spec.ts: 23E51E02E57277C8BCAE73682B0433401932CE5A75F6458A8342CBF4E3A6099E.

Hashes de baseline.registry.ts y data-source.ts idénticos a sus aceptaciones previas; ninguno editado durante esta revisión.

## Referencia y continuación

docs/database/01-baseline-parcial.preview.md contiene reconstrucción documental manual legible de los CREATE revisados, fuente/hash y límites, no salida generada por TypeORM ni SQL de producción. docs/database/README.md fija actualización derivada en cada lote y distinción captura/generación/reconstrucción. No se creó un runner SQL alternativo.

Siguiente ticket preparado OD-006-G02b-AGY.md: solo migración 01 y su test para tipos_documento/personas/persona_documentos; entrega secuencial sin ejecutar ahora. Luego G02c completa sección legacy antes de cerrar L1. No nuevas revisiones arquitectónicas generales ni acceso Fuente/IVA. Solo documentación modificada por Codex; sin DB, cambios Git, commits, push o despliegues.
