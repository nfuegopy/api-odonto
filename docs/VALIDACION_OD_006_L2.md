# OD-006 L2 - Integracion y aceptacion

> **Estado vigente (2026-11-19): ACCEPT_OFFLINE.** Tras las rondas de correccion R1-R5, la compuerta final offline cerro los bloqueos B01-B04. Evidencia final: Jest 14 suites / 270 tests PASS, `tsc --noEmit` y `nest build` exit 0; frontend PHPUnit 27 tests / 499 aserciones PASS. La aceptacion cubre codigo y pruebas offline: DB1 (MySQL real, UTC del pool, migraciones reales) sigue NO autorizado y el registro permanece INCOMPLETE. El contenido siguiente es la evidencia historica del 2026-11-15, anterior a C4/A3/R2-R5, y se conserva sin alterar.

Fecha: 2026-11-15. Estado: FAIL de aceptacion del lote; integracion 02 y pruebas aisladas PASS. No se acepta ni publica el flujo funcional L2.

## Evidencia independiente

- Jest invocado con --runInBand --runTestsByPath sobre config, registry, legacy-baseline, account-schema, account-geography-integration, geography-schema, verification-schema, auth-token-schema, auth.service y jwt.strategy.
- Exit 0: 10 suites / 113 tests PASS, 0 fallos, 0 snapshots; 23.505 s, ninguna advertencia de Jest. No se contabilizaron aserciones independientemente.
- node node_modules/@nestjs/cli/bin/nest.js build: exit 0, sin diagnosticos.
- node node_modules/typescript/bin/tsc --noEmit: exit 1, TS2349 en test/app.e2e-spec.ts:20 (namespace import supertest no invocable). No se ejecuto ese e2e ni AppModule.
- Diagnostico offline getMetadataArgsStorage + DefaultNamingStrategy confirma UNIQUE implicitos y explicitos redundantes de Pais. Para tokens, metadata genera UQ_a7838d2ba25be1342091b6695f1 / UQ_91185d86d5d7557b19abbb2868b y FK legacy; 08 crea otros nombres explicitos. Hay drift aunque Jest pase.
- config/registry verifican INCOMPLETE y rechazo de factory DataSource; no se cambiaron esos archivos. Esta garantia NO convierte el arranque legacy AppModule en seguro: runtime sigue prohibido.

## Componentes conformes en revision estatica/aislada

- Codex compuso 02: preflight de usuarios y las tres tablas geograficas ANTES del primer DDL, up cuenta->geografia y down geografia->cuenta. Helper vuelve a verificar tablas antes de su DDL. Nueva suite aporta 18 tests: up/down con filas, resultados ilegibles y orden integrado. DDL no es transaccional; exige exclusividad de escritores durante una futura ejecucion autorizada.
- 02 sustituye activo=1 legacy por pending_email/activo=0, email_normalized ASCII/bin UNIQUE, email_verified_at datetime(6), email_version/authz_version int unsigned positivos, rol nullable. PK/FK int unsigned preservadas. No backfill ni autoactivacion.
- 03: hash binary(32), UNIQUE hash y usuario/purpose/slot; CHECK NULL-safe, terminales excluyentes y expires>created; FK RESTRICT. No plaintext. Las fechas DATETIME no convierten timezone. Es esquema: generacion, resend/consumo y transacciones reales de verificacion no implementados ni aceptados.
- 08 preflight de ambas tablas antes de ALTER en ambas direcciones, quita plaintext y mantiene FK RESTRICT y fechas legacy. Down solo vacio, restaura estructura, nunca secretos. Compatibilidad de nombres con entidades pendiente A3.
- Auth persiste SHA256 con separacion odonto:refresh:/odonto:reset:, tokens aleatorios 32 bytes, consumo condicional affected=1. Login/refresh/JWT rechazan cuentas no activas/no verificadas; JWT exige authz_version vigente. La prueba affected=0 es simulacion, no certifica carreras reales MySQL.
- No cambios tenant/membresias nuevos en este lote; rol global no acredita permisos clinicos. Aislamiento clinico completo sigue condicionado a lotes posteriores.

## Bloqueos obligatorios

1. UsuariosService.create y Google provisioning no rellenan email_normalized NOT NULL; otros writes legacy de email/estado deben quedar coherentes. Registro no utilizable tras 02. Ademas bienvenida pasa password plaintext a notificaciones y logs incluyen email/error de transporte. C4.
2. updatePassword/update administrativo no incrementan authz_version ni revocan refresh. Reset/cambio permiten continuidad de sesiones comprometidas. Revocacion y rotacion deben ser coherentes bajo concurrencia y rollback. C4.
3. auth.controller google/callback pone access_token y refresh_token en URL. NO esta deshabilitado actualmente. Bloquea exposicion a usuarios/publicacion L2; C4 debe deshabilitar inicio y callback antes de Passport, sin habilitar nuevo OAuth.
4. Metadata y DDL divergentes en Pais/tokens. A3.
5. Chequeo TS completo rojo por supertest. A3, sin ejecutar e2e.
6. Driver mysql2 Buffer/timezone, enforcement CHECK (MySQL >=8.0.16), defaults TIMESTAMP/explicit_defaults_for_timestamp, DDL y up/down reales NO validados. Pendientes UTC pool-wide y futura DB1 explicitamente autorizada; no se conecto MySQL.

## Documentacion, Git y siguiente paso

SQL: docs/database/L2-parcial.preview.md (copia en api/docs/database), captura exacta de strings de migraciones 02/03/08 usando runner mock, con hashes fuente/helper. No es SQL generado por driver ni esquema MySQL certificado. Se etiqueta candidato y debe regenerarse despues de A3.

Tickets manuales: .ai-local/delegaciones/OD-006-L2-R1-CLAUDE.md (C4: consumidores/seguridad) y OD-006-L2-R1-AGY.md (A3: metadata/tests/import). Ownership exclusivo sin archivos compartidos. No ejecutados por Codex.

Sin staging, commit ni push L2: el contrato exige aceptacion completa del lote; evitar commits parciales que dejen consumidores/schema incompatibles. HEAD sigue ea57fd31bd3468a24e568992ad037258f2c0182a (L1). Ningun hash nuevo ni comando de publicacion pendiente para este lote. Tras correcciones, Codex repite verificacion enfocada, actualiza preview, revisa staging y prepara commit/push manual de aceptados en api/a1. Frontend intacto. No L3.

No se accedio Fuente/IVA, MySQL, SMTP real, Hostinger ni produccion. No se inicio aplicacion. Git mostro avisos del sandbox sobre global ignore inaccesible y conversion CRLF; no son advertencias Jest ni errores del build.
