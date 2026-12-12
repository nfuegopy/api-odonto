# Referencias SQL documentales

Estos archivos Markdown contienen previews parciales derivados de migraciones revisadas. **No son scripts ejecutables, dumps, esquema independiente ni SQL de producción verificado.** La autoridad es la migración TypeORM versionada; nunca mantener un DDL paralelo a mano como fuente alternativa.

Convenciones de procedencia:

- **Reconstrucción documental manual**: copiada/reformateada por lectura de la migración; declararlo y registrar ruta/hash de origen. No llamarla SQL generado por TypeORM.
- **Captura exacta**: en futuras revisiones, si se usa un QueryRunner mock para capturar argumentos de query, indicar método y hash; captura de SQL literal no equivale a generación del driver.
- **Generado por TypeORM/driver**: reservar esa etiqueta para salida realmente obtenida y documentada del generador, sin presumir verificación de MySQL. No generar cambios contra bases por esta documentación.

Tras cada lote revisado, Codex actualiza la referencia correspondiente y su hash/alcance desde la migración aceptada, conservando distinción entre estado intermedio y final. Un agente puede proponer el delta en su informe; no marcarlo revisado antes de validarlo. No incluir secretos, seeds, credenciales, CREATE DATABASE/USE ni órdenes de ejecución. La baseline incompleta y los gates UTC/DB1 continúan vigentes.

## Modelo de datos navegable (`modelo/`)

`modelo/` contiene el explorador HTML, el DER (Mermaid y DBML), el diccionario de datos, el informe de consistencia y el DDL por tabla. Todo se genera con `tools/db-docs/` desde el esquema real de `odontologia_api_test`, leído en solo lectura.

Los archivos `modelo/ddl/*.ddl` son **capturas exactas** de `SHOW CREATE TABLE`, con su origen, fecha y migración de procedencia en el encabezado. No son scripts ejecutables ni una fuente paralela: la autoridad sigue siendo la migración. Uso y actualización: `modelo/README.md`.
