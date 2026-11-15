# API Odontológica — baseline completa de código

NestJS + TypeScript + TypeORM. Repositorio https://github.com/nfuegopy/api-odonto, rama a1. Incluye entrypoint, AppModule, controladores, servicios, DTOs, entidades, guards, correo, catálogos, módulos de negocio, configuración, locks y pruebas. Baseline completa de código no significa esquema o producto odontológico terminados.

## Instalación y build

Requisitos usados: Node 22.11.0 y npm. Desde un clone de a1:

```powershell
npm ci --ignore-scripts --no-audit --no-fund
npm run build
node node_modules/jest/bin/jest.js --runInBand --no-cache --runTestsByPath src/database/tests/config.spec.ts src/database/tests/registry.spec.ts src/database/tests/legacy-baseline.spec.ts
```

Revisar scripts nativos antes de habilitarlos. No se necesitan archivos del IVA original para compilar. Se retiró api-core-base:file:, dependencia autorreferente sin consumidores en src que generaba un enlace recursivo.

## Ejecución y limitaciones

.env.example documenta configuración sin secretos: copiarla localmente y generar JWT_SECRET/configurar una BD exclusiva solo cuando se autorice. API 9131; MySQL local propuesto 3306. No ejecutar migraciones ni arrancar API por esta publicación. synchronize=false; factory OD-006 bloqueada, registro INCOMPLETE, migración 01 parcial y UTC del pool pendiente. AppModule heredado requiere más tablas que esta baseline parcial; reconciliación pendiente en OD-006. No hay usuarios iniciales ni seguridad clínica certificada.

IVA/OCR, contribuyentes, comprobantes, suscripciones/cobranzas y RG90 se conservan por sus dependencias. Sin facturas, RUC de clientes, dumps o credenciales. SMTP/Google/R2 no configurados. El correo heredado conserva branding IVA y bienvenida con contraseña: no habilitar entrega real hasta adaptar verificación. Se retiró el BCC fijo externo y se reemplazó contraseña temporal compartida por CSPRNG. OCR puede descargar su modelo español al usarse; no se publica ese artefacto runtime.

Tests plantilla/e2e se conservan sin declararlos aprobados; e2e importa AppModule y no debe ejecutarse sin BD exclusiva. Evidencia de las suites autorizadas en docs. SQL de docs/database es documental, no script de producción. G02b pausado durante corrección de publicación. No dependencias, env real, logs, caches, datos o AI handoffs versionados.
