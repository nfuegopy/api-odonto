# Corrección de publicación — baseline de código completa

La entrega inicial de 18 archivos era insuficiente para instalar/build de NestJS. Esta corrección incluye el código y configuración completos de la copia local, sin tocar Fuente ni importar historial, datos o secretos. Se agregan 187 archivos fuente/config que estaban sin rastrear y este informe: **18 → 206 archivos rastreados**. Migraciones y funcionalidades odontológicas nuevas siguen incompletas; no se presentan como terminadas.

Recuperados para Git: src/main.ts, AppModule/servicios/controladores raíz, auth completo, guards/decoradores/DTOs/notifications, usuarios/personas/documentos, roles/menús/geografía, módulos de negocio/IVA/OCR/cobranzas/exportaciones, Nest CLI/ESLint/Prettier, configuración de tests/e2e y .env.example sin credenciales. Los 353 archivos fuente del manifiesto local P1 (ambos proyectos) quedan representados en los índices, con las sanitizaciones documentadas; ningún archivo de aplicación seleccionado se omite por falta de adaptación odontológica.

## Auditoría y decisiones antes de staging

- Código fiscal conservado porque AppModule y entidades lo consumen; sin facturas/RUC de clientes, dumps, SQL de datos o credenciales. Funcionalidad no validada para clínica. Solo preview SQL Markdown de migración parcial.
- Eliminados contraseña temporal compartida y BCC fijo de correo externo. La contraseña temporal ahora usa crypto.randomBytes; no se crearon usuarios o env reales. Correo/Google/R2 pendientes de adaptación segura, sin entrega real configurada.
- Retirada dependencia api-core-base:file: en package.json/lock: autorreferencia sin imports en src que generaba enlace recursivo. No cambio de versiones ni actualización masiva de paquetes.
- Tokens refresh/reset legacy en texto, permisos globales/tenant incompleto, OAuth y storage público siguen riesgos documentados, no corregidos por publicar código. No habilitar runtime sobre la baseline incompleta. Ver decisiones OD-006 del workspace para implementación futura.
- node_modules, caches npm, dist, datos y handoffs siguen ignorados. OCR obtiene el modelo español al ejecutarse; no se publica archivo entrenado descargado ni se falsifica un reemplazo. Config ejemplo usa puerto MySQL 3306 y secretos vacíos.

## Verificación realizada sin base

- Build API en árbol local completo: exit 0.
- Jest autorizado OD-006: **17/17, 3 suites, cero fallos/warnings**; mocks, sin MySQL.
- Extracción limpia de TODO el índice mediante checkout-index, sin código local ignorado/env: build NestJS exit 0. Dependencias instaladas existentes enlazadas desde node_modules; no se repitió descarga/instalación fresca ni se presenta como tal. Sí se verifica suficiencia de archivos fuente del índice para compilar.
- Manifests/lock conservan dependencias fijadas sin la autorreferencia. Instalación reproducible desde clone documentada en README; credenciales/dependencias no se versionan.
- Revisión de contenidos staged: sin firmas privadas de claves/tokens detectadas, emails reales fuera de metadata pública de locks ni URLs de IVA original/QA. Escaneo acotado, no certificación universal de secretos.

Sin cambios de los archivos aceptados G01-R1/M1/G02a ni del contrato OD-007. No se ejecutaron app, MySQL, migraciones, seeds, correo o despliegues. G02b pausado. El commit adicional conserva historia y debe publicarse con push normal a a1; nunca force.
