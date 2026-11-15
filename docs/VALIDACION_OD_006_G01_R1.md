# OD-006-G01-R1 — aceptación independiente

Estado: **PASS / G01-R1 aceptado y G01 cerrado en su alcance de preparación sin conexión**. No se acepta un registro operativo, runtime, baseline ni UTC de pool. OD-006-DB1 no autorizado. P1 continúa y OD-007 permanece cerrado.

## Evidencia Codex

Leídos ticket R1 y tres archivos reales. Desde sistema-odontologico/api se ejecutó:

`node node_modules/jest/bin/jest.js --runInBand --no-cache --runTestsByPath src/database/tests/config.spec.ts`

Resultado real: **1 suite PASS, 8/8 pruebas PASS, 0 fallos, 0 snapshots, sin warnings emitidos; exit 0**, 0,794 s. Jest no entrega recuento de aserciones en esta salida. No se ejecutaron otras suites, initialize/connect, migraciones, seeds o consultas reales.

SHA-256 revisados:

- assert-local-target.ts: FB78860B04FCEE028895888B25BB2FDBBF8E070EAAAD9596A7BB0FF7F89E3C00.
- data-source.ts: 9C7D2EE19302FA6FF42C4215B111B7D0D6234ED38D70FAB79190A1B46A7918FF.
- tests/config.spec.ts: D56CF79ED8CD3D0828CBF9CFBD493EC0BA2AA55E313D2D82DCD8A0B7E9F3A7C5.

## Comprobaciones

- **Factory bloqueada**: createLocalDataSource valida configuración y lanza incondicionalmente; DataSource es import type, no se construye instancia. Stubs, requiredNames coincidentes y flags de desbloqueo del caller siguen rechazados. No existe rama de retorno ni parámetro que habilite factory.
- **Registro**: requiredNames sigue siendo auxiliar de planificación, no autorización. Rechaza referencias y nombres duplicados, objetos/globs/AppModule y nombres fiscales probados. El builder admite clases de prueba como planificación, pero no es registro revisado ni gateway de ejecución. No se certifica semántica de decoradores todavía.
- **Targets**: host exacto 127.0.0.1, puerto numérico 3306 y allowlist dev/test; modo test solo test. Casos de host/schema/puerto alternativos y URL/socket/replication rechazados. Allowlist exportada ahora congelada y push rechazado. Sin fallback env/remoto.
- **Inmutabilidad**: options, entities, migrations y subscribers congelados; arrays copiados antes de congelar. Alterar array original de entidades no altera options; push sobre registros congelados falla. Referencias a constructores no se congelan internamente: alcance es estructura de configuración, no proteger contra código arbitrario que reemplace módulos/monkeypatches en el proceso.
- **Opciones forzadas**: construcción explícita mantiene mysql, synchronize=false, migrationsRun=false, dropSchema=false, utf8mb4 y timezone Z frente al input malicioso de pruebas. Ningún spread de opciones arbitrarias crea un escape.
- **UTC**: helpers de QueryRunner y sus mocks mantienen SET/SELECT previos y denegación si falla. Cobertura limitada al wrapper, sin pool. No habilitar repositorios, DataSource.query ni runners directos por esta aceptación.
- **Sin DB**: no import de DataSource constructor runtime, factory no lo instancia y consultas de pruebas son mocks. Afirmación limitada a esta ejecución/archivos revisados; no auditoría de todo proceso ajeno.

## Riesgos y siguiente microticket

Persisten: registro real inexistente/incompleto, entidades y migraciones pendientes; timezone Z cliente no fija time_zone del servidor; UTC requiere cobertura de cada conexión adquirida/reutilizada antes de SQL de negocio. No se ha verificado MySQL/DDL, versión, FKs, CHECKs, locks, seeds o permisos runtime. Builder de opciones es exportado y podría usarse fuera del gateway por código adicional: no autoriza construir un DataSource externo ni constituye sandbox frente a código arbitrario. Ningún consumidor operativo se integra por este cierre.

Siguiente ticket preparado: .ai-local/delegaciones/OD-006-G01-M1-AGY.md, solo inventario cerrado inmutable y tests, con estado INCOMPLETE y getter ejecutable bloqueado. Las entidades/migraciones futuras no existen aún: no inventar imports/clases para simular registro completo. Integración de referencias ejecutables vendrá tras implementarlas/revisarlas y resolver UTC del pool, sin desbloquear acceso automáticamente.

Solo documentación modificada por Codex en esta validación. No acceso Fuente, IVA, Hostinger/producción ni MySQL. No cambios Git/remotos, commits, push o despliegues.
