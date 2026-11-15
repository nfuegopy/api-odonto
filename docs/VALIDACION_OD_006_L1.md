# OD-006 — cierre L1 / G02c

**PASS: L1 cerrado como baseline legacy 01 completa en código, no como esquema seguro final ni ejecutado.** G02a/b ya aceptados; Codex revisó solo delta G02c contra ticket, entidades de la copia y dictamen real Claude C2. Ninguna reauditoría P0.

## Ejecución independiente

Desde api: `node node_modules/jest/bin/jest.js --runInBand --no-cache --runTestsByPath src/database/tests/legacy-baseline.spec.ts src/database/tests/config.spec.ts src/database/tests/registry.spec.ts`.

Resultado real: **3 suites PASS, 17/17 pruebas PASS, 0 fallos, 0 snapshots y sin warnings emitidos; exit 0**, 1,148 s. Jest no informa número de aserciones; no se inventa. Test QueryRunner captura SQL, no abre MySQL ni aplica constraints. Comparación de diff: solo migración 01 y su test cambiaron en aplicación; los primeros seis CREATE y su cobertura permanecen. Aserciones repetidas de collation en G02b se retiraron del test pero el SQL conserva el mismo engine/charset/collation: inspección realizada, no regresión de esquema.

SHA-256 de entrega:

- Migración 01: C184F76718066C25D3CD8B62828C63CB4E5BCC813BC64A365CA80EF756FAA926.
- legacy-baseline.spec.ts: C60F74077D6BA082083E6B2CD3B4C1AB4FF82532B08D5ED573A2A781ADB124FD.

## Esquema y compatibilidad C2

Up: paises→departamentos→ciudades→tipos_documento→personas→persona_documentos→roles→usuarios→refresh_tokens→password_reset_tokens. Down exactamente inverso; sin FOREIGN_KEY_CHECKS=0 ni datos/seeds. PK id int unsigned autoincremental en todas las tablas; FKs con tipos coincidentes y columnas/índices/UNIQUE/nullability acordados.

Roles nombre varchar(50) UNIQUE/descripcion nullable. Usuarios email/password varchar(255), persona/rol requeridos, email UNIQUE, fecha_creacion timestamp(0) con CURRENT_TIMESTAMP, es_temporal default 0 y COMMENT literal; FKs NO ACTION según metadata legacy. Tokens token varchar(64) UNIQUE, expira_en timestamp NOT NULL sin DEFAULT explícito, flag default 0, created_at timestamp(6) CURRENT_TIMESTAMP(6), FK usuario CASCADE legacy. No ON UPDATE CURRENT_TIMESTAMP agregado. Nuevos UQ/FK coinciden con DefaultNamingStrategy calculada en C2; índices idx de soporte explícitos. Nombres descriptivos G02a/b preservados y reconciliación final pendiente antes de DB1.

SECTION_STATUS ahora expresa 01 completa CODE_ONLY, no COMPLETE del registro. Hash registry 4E114FB4CC73F3B5BCF56F9126674DE9ED44064F4FCFB35B39D6E8F98C177A70 y factory 9C7D2EE19302FA6FF42C4215B111B7D0D6234ED38D70FAB79190A1B46A7918FF sin cambios; tests confirman INCOMPLETE y factory bloqueada.

## Advertencia obligatoria de seguridad

**activo DEFAULT 1 y token plaintext son exclusivamente compatibilidad de migración intermedia vacía. No se aceptan como modelo final ni autorizan usuarios no verificados.** No hay INSERT o cuentas creadas; ninguna aplicación debe ejecutarse sobre 01 como esquema final. El acceso de BD/runtime permanece bloqueado, DB1 no autorizado.

L2/02 debe introducir account_status default pending_email, email_verified_at nulo, activo default 0 solo proyección con CHECK, email/authorization versions y rol global nullable. L2/08 debe reemplazar token plaintext vacío por hash binary(32) y RESTRICT, abortando filas preexistentes sin borrarlas silenciosamente. Nuevos tokens de verificación se almacenan solo como hashes con slot único y expiración. No persistir secretos al convertir ni marcar cuentas verificadas automáticamente.

**Bloqueo funcional pendiente**, no resuelto por esta aceptación: validateUser/login/refresh/JWT deben comprobar cuenta activa/verificada/versión y hashes antes de emitir/aceptar tokens. Los servicios legacy actuales no proporcionan esa garantía; la factory cerrada de OD-006 tampoco protege por sí sola AppModule heredado. Prohibido arrancarlo o habilitar cualquier emisor hasta pruebas funcionales negativas de cuentas pending/disabled y rol/membresía. Esta aceptación de schema no afirma que las cuentas futuras ya estén protegidas por código.

explicit_defaults_for_timestamp, versión/motor, sesión UTC para cada conexión y constraints reales solo se verifican en fase DB autorizada. No se certifican con mocks. OD-007 sigue cerrado y no se relajan sus expectativas de frontend.

## Documentación e integración

Preview docs/database/01-baseline-parcial.preview.md actualizado con diez CREATE capturados literalmente por QueryRunner mock tras transpilación local; script de captura solo local en .ai-local. No SQL generado por schema builder ni ejecutado en servidor; se distingue de reconstrucciones manuales previas. Up/down capturados 10/10, operaciones BD 0.

G02c se prepara para commit API/a1 con sus dos archivos y documentación aceptada. Sin cambios frontend, Git remoto, MySQL, Fuente/IVA, seeds, producción/Hostinger o despliegue. L2 preparado en ticket nuevo, no ejecutado. La aceptación P1/OD-008 sigue pendiente.
