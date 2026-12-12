# Modelo de datos: explorador y documentación

Documentación técnica de la estructura **real** de la base MySQL, contrastada con las migraciones y las entidades TypeORM. Sirve para entender la arquitectura de datos actual antes de agregar módulos. **Solo documenta: no corrige nada.**

| Qué | Dónde |
|---|---|
| **Explorador navegable** (DER con zoom y búsqueda, fichas de tabla, DDL, multitenancy, consistencia) | `explorador/index.html` |
| DER completo y por dominio (Mermaid) | `der/completo.mmd`, `der/<dominio>.mmd`, vista previa en `der/DER.md` |
| DER en DBML (dbdiagram.io, extensión DBML de VS Code) | `der/esquema.dbml` |
| DDL real por tabla (`SHOW CREATE TABLE`) | `ddl/<tabla>.ddl`, índice en `ddl/INDICE.md` |
| Diccionario de datos | `DICCIONARIO_DATOS.md` |
| Informe de consistencia MySQL ↔ migraciones ↔ entidades | `INFORME_CONSISTENCIA.md` |
| Datos intermedios (insumo del generador) | `datos/esquema-mysql.json`, `datos/esquema-codigo.json` |

## Abrir el explorador

Abrir `explorador/index.html` con doble clic, o pegar en Chrome o Edge:

```
file:///D:/VisualStudio%20Proyectos/Varios%20Proyectos/Odontologica/sistema-odontologico/api/docs/database/modelo/explorador/index.html
```

- Es un único archivo estático con los datos incluidos. No necesita servidor ni red.
- Su política CSP (`default-src 'none'`) bloquea cualquier solicitud externa.
- No se publica ni se integra al frontend Laravel.
- No hay endpoint de introspección en NestJS.

**Uso:**
- `/` busca por tabla, columna o función.
- En el DER:
  - la rueda hace zoom y arrastrar el fondo mueve la vista;
  - se pueden arrastrar las tablas (la posición se recuerda en el navegador);
  - clic resalta las relaciones de la tabla; doble clic abre su ficha.
- Las URL `#tabla/<nombre>` y `#der/<dominio>:<tabla>` sirven como enlaces directos.
- "Descargar SVG" exporta el diagrama visible.

## Qué contiene y qué no

- **Solo estructura.** Tablas, columnas, tipos, nulabilidad, defaults, PK, FK, índices, CHECK, engine y collation.
- **Sin filas de datos.** De la tabla `migrations` se lee solo el nombre y el timestamp de cada migración, que no son datos personales.
- **Sin el contador de filas.** Del DDL se quita `AUTO_INCREMENT=<n>` porque revela volumen.
- **Sin credenciales.** El extractor lee la credencial de un archivo externo al repositorio y nunca la imprime ni la escribe.
- **Los `.ddl` son capturas, no scripts.** La fuente de verdad sigue siendo cada migración (ver `../README.md`).
  - La extensión no es `.sql` a propósito: el `.gitignore` excluye `*.sql` para no subir volcados, y esa protección no se modifica.

## Actualizar (después de una migración nueva o un cambio de entidades)

Desde `sistema-odontologico/api`:

```bash
# 1. Esquema real, solo lectura (transacción READ ONLY, solo INFORMATION_SCHEMA y SHOW CREATE TABLE)
node tools/db-docs/extraer-mysql.cjs --env-file ../../.ai-local/secrets/test-migrator.env
# 2. Entidades, migraciones (SQL capturado sin base) y vínculos con módulos/servicios
node tools/db-docs/analizar-codigo.cjs
# 3. Generar DER, DBML, DDL, diccionario, informe y explorador
node tools/db-docs/generar.cjs
```

**Notas de cada paso:**
- **Paso 1:**
  - Solo acepta host loopback y la base `odontologia_api_test`; nunca `odontologia_api_dev`.
  - Acepta `DBDOCS_USER` y `DBDOCS_PASSWORD`, o `TEST_MIG_DB_USER` y `TEST_MIG_DB_PASSWORD`, desde el archivo o el entorno.
  - Rechaza cualquier sentencia que no sea de lectura.
- **Paso 2:**
  - No se conecta a ninguna base.
  - Ejecuta el `up()` de cada migración contra un QueryRunner simulado que solo guarda el SQL.
  - Si una migración usa una sentencia DDL que el parser no reconoce, falla. No la omite en silencio.
- **Paso 3:** al agregar una tabla, sumar su dominio y su función en `tools/db-docs/dominios.json`. Es el único insumo manual. Si falta, la tabla aparece como "sin clasificar". Ese archivo también guarda `observacionesManuales`: hallazgos verificados leyendo el código, que el análisis automático no puede deducir (p. ej. el efecto de `MenuRolGuard`).

**Commit:** commitear juntos `docs/database/modelo/` y, si cambió, `tools/db-docs/dominios.json`.

**Sin acceso a MySQL:** se puede correr solo el paso 2 y el 3 con el `esquema-mysql.json` anterior. El informe compara entonces contra esa captura vieja; indicarlo en el commit.

## Cómo se calcula

- **Cardinalidad:**
  - El padre es `1` si las columnas de la FK son NOT NULL, y `0..1` si alguna es nullable.
  - El hijo es `0..1` (1:1) si las columnas de la FK cubren la PK o un índice único; si no, es `N`.
- **Multitenancy:**
  - *Por clínica*: tiene `clinic_id NOT NULL` con FK a `clinics`, o está anclada por una FK compuesta `(clinic_id, x)` a otra tabla por clínica.
  - *Clínica opcional*: tiene `clinic_id` nullable.
  - *Compartida*: no tiene `clinic_id`.
- **Aislamiento de cada FK:**
  - *misma clínica*: compuesta con `clinic_id` en ambos lados;
  - *tenant*: hacia `clinics`;
  - *a compartida*;
  - *alerta*: FK simple entre dos tablas por clínica, sin garantía en la base.
- **Vínculos con el código:**
  - entidad y archivo;
  - módulo que la registra con `TypeOrmModule.forFeature` y si `AppModule` lo carga;
  - servicios, controladores y otros archivos que usan la clase de la entidad (sin contar comentarios).

## Herramientas

`tools/db-docs/`: `extraer-mysql.cjs`, `analizar-codigo.cjs`, `capturar-migraciones.cjs`, `sql-esquema.cjs`, `generar.cjs`, `explorador.template.html`, `dominios.json`.

- Son `.cjs` a propósito. Un `.ts` fuera de `src/` entraría en `tsconfig.build.json` y cambiaría la estructura de `dist/`, rompiendo `node dist/main`.
- Quedan fuera de Jest (`rootDir: src`), de ESLint (`src` y `test`) y del build.
