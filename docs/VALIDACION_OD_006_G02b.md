# OD-006-G02b — aceptación de documentos/personas

**PASS en alcance de implementación parcial con SQL capturado por mocks.** AGY informó dos archivos y pruebas correctas; Codex verificó los cambios reales, las entidades locales pertinentes y repitió la suite. No se usó MySQL ni se ejecutó DDL/seed real.

## Resultado independiente

Desde sistema-odontologico/api:

`node node_modules/jest/bin/jest.js --runInBand --no-cache --runTestsByPath src/database/tests/legacy-baseline.spec.ts src/database/tests/config.spec.ts src/database/tests/registry.spec.ts`

**3 suites PASS, 17/17 pruebas PASS, 0 fallos, 0 snapshots, sin warnings emitidos; exit 0**, 1,159 s. AGY reportó 99 aserciones; la salida Jest independiente no muestra ese recuento, por lo que no se presenta como cifra comprobada por Codex.

Únicos cambios de aplicación: migración 01 y legacy-baseline.spec.ts. G02a SQL preservado intacto; clase/nombre/timestamp sin cambio, SECTION_STATUS declara parcial G02a+b. Sin cambios de registry/DataSource, Source/IVA, estado Git, auth u otros módulos por el agente.

## Criterios verificados

- Seis CREATE: paises→departamentos→ciudades→tipos_documento→personas→persona_documentos; seis DROP inversos. PK y todas las FK int unsigned; PK auto, engine/collation consistentes.
- tipos_documento: nombre varchar(100) y codigo varchar(10) NOT NULL, cada uno UNIQUE.
- personas: nombre/apellido NOT NULL sin regla de no vacío; telefono/direccion/ciudad nullable con longitudes correctas; FK ciudad SET NULL/UPDATE RESTRICT e índice explícito, sin CHECK incompatible.
- persona_documentos: numero varchar(50) NOT NULL sin UNIQUE inventado; vencimiento date nullable; referencias persona/documento NOT NULL, CASCADE/RESTRICT respectivos e índices, UPDATE RESTRICT.
- Sin INSERT, cuentas, seeds, columnas 02, roles/usuarios/tokens G02c, ni FOREIGN_KEY_CHECKS=0. Reversión validada estática/mock, no en servidor. No se certifican sintaxis/constraints MySQL reales.

SHA-256 revisados:
- Migración 01: 4EE98585366E5FD5E4E393E1208E34E5D310282AA29946D3AF475BE2790A20CF.
- legacy-baseline.spec.ts: 43CD77D03AC0FF500B2BB189191F9D97F0F1974051CCDB986FB5DC38DDE737A1.

## Integración

Preview SQL documental actualizado en docs/database/01-baseline-parcial.preview.md con seis tablas y nuevo hash; reconstrucción manual, no SQL generado ni ejecutado. Informe Claude C2 recibido APTO e incorporado en REVISION_CLAUDE_OD_006_C2.md y ticket G02c. Precisiones timestamp/default/names verificadas localmente sin conexión; pendientes de metadata final/servidor explícitos.

G02b puede incluirse en commit aceptado de api/a1 con estos informes/preview; no cambios frontend. G02c no se ejecuta automáticamente. Baseline/registro INCOMPLETE, factory bloqueada, UTC pool y DB1 pendientes. Sin despliegues ni acceso Fuente/IVA/Hostinger/producción.
