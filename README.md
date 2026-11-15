# API Odontológica — entregas aceptadas P1

Repositorio independiente: https://github.com/nfuegopy/api-odonto; rama a1.

Este primer commit contiene únicamente configuración/dependencias de referencia y los archivos aceptados de preparación OD-006: G01-R1, manifiesto M1 y sección geográfica G02a. No es una API completa ni lista para arrancar. El código de la copia que todavía no fue aceptado para publicación permanece local y sin rastrear; no se incorpora implícitamente por este commit.

Registro INCOMPLETE; factory DataSource bloqueada. Migración 01 parcial: paises, departamentos, ciudades. No ejecutar DDL/seeds ni habilitar runtime; UTC para todo el pool, resto de entidades/migraciones y autorización DB1 siguen pendientes. synchronize/migrationsRun/dropSchema permanecen false.

Evidencia en docs/VALIDACION_OD_006_G01_R1.md, docs/VALIDACION_OD_006_G01_M1.md y docs/VALIDACION_OD_006_G02a.md. SQL documental manual, no ejecutable, en docs/database/01-baseline-parcial.preview.md. Los informes reflejan el estado de aceptación de cada entrega; las restricciones históricas Git se sustituyen por autorización posterior del propietario para lotes aceptados.

Pruebas de este alcance, tras instalar dependencias del lock sin scripts:

```powershell
node node_modules/jest/bin/jest.js --runInBand --no-cache --runTestsByPath src/database/tests/config.spec.ts src/database/tests/registry.spec.ts src/database/tests/legacy-baseline.spec.ts
```

El manifiesto y las pruebas son locales/simuladas; no prueban MySQL ni seguridad clínica runtime. Sin credenciales, usuarios privilegiados, dumps ni datos reales. Orígenes IVA solo como procedencia histórica; nunca remotos del proyecto.
