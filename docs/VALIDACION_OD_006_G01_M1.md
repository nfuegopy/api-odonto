# OD-006-G01-M1 — aceptación del manifiesto declarativo

**PASS para alcance declarativo; INCOMPLETE y no ejecutable.** Revisión independiente Codex; no inferida de la entrega AGY.

Desde sistema-odontologico/api:

`node node_modules/jest/bin/jest.js --runInBand --no-cache --runTestsByPath src/database/tests/registry.spec.ts src/database/tests/config.spec.ts`

Resultado: **2 suites PASS, 13/13 pruebas, cero fallos, cero snapshots y sin warnings emitidos; exit 0**, 0,979 s. No recuento de aserciones disponible. Ninguna conexión ni SQL real.

## Contraste de esquema

22 entradas exactas: 10 legacy/adaptadas + 12 nuevas. Tablas/exports/rutas únicos y consistentes con manifiesto/C1. PK/FK int unsigned explícitas; Usuario final rol_id nullable; estado único con CHECK activo/verificación. Tipos de todas las FK emparejados a los destinos declarados, sin inferir signedness por defecto.

Membresía UNIQUE(clinic_id,user_id), UNIQUE(clinic_id,id) y junction con PK(clinic_id,membership_id,clinic_role_id); FK compuesta al scope de membresía y FK a catálogo clínico, sin plataforma. Empleado con clínica propia NOT NULL y relación opcional compuesta a membresía; la bandera nullable de relación no es una instrucción de hacer clinic_id nullable.

Tokens verificación hash binary(32), slot UNIQUE(user_id,purpose,active_slot), CHECK NULL-safe, tiempos y exclusión consumed/revoked. Invitación hash/slot por clínica+email y FKs RESTRICT; su CHECK todavía se describe en lenguaje declarativo y deberá concretarse con fechas/terminales/coherencia accepted_by en G08. Refresh/reset distinguen CASCADE transitorio 01 y RESTRICT/hash finales 08. Excepciones legacy de Persona/PersonaDocumento documentadas.

Ocho migraciones tienen nombres, clases, timestamps y rutas exactos 01..08. Dependencias solo a órdenes anteriores; 01 crea bases de identidad/geografía, 02 adapta cuenta/códigos, 03 verifica, 04 plataforma, 05 clínica/roles, 06 membresías multirrol/empleados, 07 invitación/eventos, 08 hash auth. El orden es declarativo: no se cargó ninguna clase de migración ni se ejecutó DDL.

Inventario no enumera cada columna ni cada UNIQUE legacy: no sustituye entidades actuales/diseño C1. Por ejemplo conservar UNIQUE nombre/código de TipoDocumento aunque no esté en sus strings de invariantes. Estas precisiones quedan en tickets, no son nuevos requisitos ni afirman SQL validado.

## Inmutabilidad y cierre

Freeze recursivo de objeto, descriptores, PK/FK, invariantes y dependencias; pruebas reales rechazan mutaciones anidadas. Import único type-only; sin imports runtime de entidades/migraciones ausentes, clases placeholder, glob, escaneo dinámico o constructor DataSource. Strings de nombres/clases son descriptores, no implementaciones ejecutables. Getter declarativo rechaza argumentos; getter ejecutable lanza siempre, aun con flags/nombres caller. Factory original sigue bloqueada según config.spec.ts y hash sin cambios.

SHA-256 nuevos:

- baseline.registry.ts: 4E114FB4CC73F3B5BCF56F9126674DE9ED44064F4FCFB35B39D6E8F98C177A70.
- tests/registry.spec.ts: 51BF80C7D90784B87D7EB1B664AF6BF85C80E17843FFAED4D7DA0515D8A0940B.

Hashes data-source.ts/assert-local-target.ts/tests/config.spec.ts idénticos a aceptación G01-R1. En src/database existen solo esos cinco archivos. Comparación con snapshot P1 y listado de nuevos archivos de api/src/frontend/app/frontend/tests: solo cinco G01/M1 nuevos y dos cambios frontend ya aceptados OD-007; no cambios ajenos detectados en esas rutas. Límite: sin historial de commits no se acredita cada acción externa ni todo archivo fuera de esas rutas. No se inspeccionó Fuente, BD, secretos o Git remoto.

## Pendientes y continuación

G02–G09 aún no implementados; DDL/metadata reales, seeds, versión MySQL y constraints/concurrencia requieren aceptación futura. **UTC de todo el pool sigue bloqueante antes de acceso runtime; QueryRunner wrapper no cubre repositorios ni conexiones nuevas/reutilizadas.** DB1 sin autorización. P1 no finalizada.

Plan eficiente preparado en PLAN_LOTES_OD_006_G02_G09.md: cuatro lotes con unidades pequeñas y una revisión al cierre de cada lote, sin repetir análisis por archivo. Primer ticket concreto OD-006-G02a-AGY.md; no despachado. Ninguna aplicación modificada por Codex en esta validación. Sin conexiones, migraciones/seeds, cambios Git, commits, push o despliegues.

## Reconfirmación solicitada sobre la misma entrega

Los cinco SHA-256 de registry/spec y configuración G01 coinciden con la revisión anterior: no se repitió análisis de esquema ni se crearon tickets duplicados. Se volvió a ejecutar el mismo comando autorizado: 2 suites PASS, 13/13 pruebas, cero fallos/snapshots/warnings, exit 0, 1,012 s. Se conserva aceptación declarativa, límites y plan de cuatro lotes ya preparados. No se ejecutaron siguientes tickets ni operaciones de BD/Git.
