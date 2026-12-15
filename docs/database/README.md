# Tesaia · Referencias SQL documentales

## Cambios locales del 15/12/2026

La serie 01–16, 18, 19 y 20 contiene 19 migraciones. No existe una 17 aplicada. La 19 crea area_types, clinic_area_types y clinic_navigation. Las asociaciones usan la clave compuesta de clínica y código de área. Las altas aceptan area_codes sin repetidos y conservan dentistry si se omite el campo. Los códigos adicionales son general_medicine y cranial_assessment. Cada alta y sus asociaciones se guardan en la misma transacción.

Las tablas heredadas menu, grupo_menu y menu_rol faltan en los dos esquemas locales. Sus entidades antiguas referencian roles generales. La navegación clínica se relaciona por código con permisos existentes y solo devuelve entradas habilitadas para la clínica. Laravel conserva la selección por sesión. Vue resuelve identificadores conocidos a rutas locales y mantiene la lista previa para servidores sin navegación. Activación mediante CLINIC_DYNAMIC_MENU=1. El contexto puede tardar 60 segundos en refrescar la presentación. NestJS autoriza cada petición. DentistryGuard exige odontología para odontograma, procedimientos y tratamientos.

La 20 añade clinic_personas.ciudad_id opcional con referencia restrictiva a ciudades. personas.ciudad_id ya existía. Los DTO reciben ciudad_id y departamento_id juntos. GET /ciudad incluye departamento y país. El selector filtra la respuesta autenticada en el navegador. El nombre histórico sigue en clinic_personas.ciudad. No hay inferencia ni conversión masiva.

Personas, pacientes, profesionales, membresías, turnos y agenda son reutilizables. Revisar el contenido clínico de consultas, precios y documentos antes de extenderlos. Las mediciones craneales tendrán su propio modelo. plan_items.procedure_id sigue requiriendo procedure_catalog. Los precios se almacenan por ítem. Los procedimientos locales sin referencia global aún no participan en planes.

La 21 agrega el origen de los procedimientos en planes. La 22 crea el Periodontograma: ver [PERIODONTOGRAMA.md](PERIODONTOGRAMA.md). Serie vigente: 01–16 y 18–22, 21 migraciones.

El DER anterior a estas migraciones y los documentos generados desde test quedan como referencias históricas hasta regenerarlos desde una copia actualizada y validada.


Estos archivos Markdown contienen previews parciales derivados de migraciones revisadas. **No son scripts ejecutables, dumps, esquema independiente ni SQL de producción verificado.** La autoridad es la migración TypeORM versionada; nunca mantener un DDL paralelo a mano como fuente alternativa.

Convenciones de procedencia:

- **Reconstrucción documental manual**: copiada/reformateada por lectura de la migración; declararlo y registrar ruta/hash de origen. No llamarla SQL generado por TypeORM.
- **Captura exacta**: en futuras revisiones, si se usa un QueryRunner mock para capturar argumentos de query, indicar método y hash; captura de SQL literal no equivale a generación del driver.
- **Generado por TypeORM/driver**: reservar esa etiqueta para salida realmente obtenida y documentada del generador, sin presumir verificación de MySQL. No generar cambios contra bases por esta documentación.

Tras cada lote revisado, Codex actualiza la referencia correspondiente y su hash/alcance desde la migración aceptada, conservando distinción entre estado intermedio y final. Un agente puede proponer el delta en su informe; no marcarlo revisado antes de validarlo. No incluir secretos, seeds, credenciales, CREATE DATABASE/USE ni órdenes de ejecución. La baseline incompleta y los gates UTC/DB1 continúan vigentes.

## Modelo de datos navegable (`modelo/`)

`modelo/` contiene el explorador HTML, el DER (Mermaid y DBML), el diccionario de datos, el informe de consistencia y el DDL por tabla. Todo se genera con `tools/db-docs/` desde el esquema real de `odontologia_api_test`, leído en solo lectura.

Los archivos `modelo/ddl/*.ddl` son **capturas exactas** de `SHOW CREATE TABLE`, con su origen, fecha y migración de procedencia en el encabezado. No son scripts ejecutables ni una fuente paralela: la autoridad sigue siendo la migración. Uso y actualización: `modelo/README.md`.
