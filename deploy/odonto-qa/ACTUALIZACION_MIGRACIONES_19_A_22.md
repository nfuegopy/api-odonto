# Actualizar QA: migraciones 19 a 22

Preparado el 15/12/2026. **No ejecutado.** Requiere autorización del propietario. Solo para `u548533417_odonto_qa`.

Punto de partida documentado: API `3bb6c3f` y 17 migraciones. **Comprobarlo antes de empezar.** Faltan cuatro: 19, 20, 21 y 22.

## Lo que hay que saber

- **La API anterior no funciona del todo después de la 21.** `plan_items.procedure_snapshot` queda obligatorio, y la versión `3bb6c3f` no lo completa: no puede agregar procedimientos a un plan. Comprobado en MySQL 8.0.44.
- Por eso las migraciones, la API y la web se actualizan en la **misma ventana**, sin usuarios trabajando.
- Las migraciones 19 a 22 no se revierten. Volver atrás significa **restaurar el respaldo y la versión anterior juntos**.
- La 19 marca como Odontología a **todas** las clínicas existentes. Confirmado por el propietario el 15/12/2026.
- **Publicar una API `91a38d9` o posterior.** Las anteriores no pueden crear consultas en MariaDB 12.3.4 (`FOR SHARE`). La `3bb6c3f`, hoy en QA, usa ese mismo bloqueo: es probable que **Atender** ya falle allí. Comprobarlo antes de actualizar.
- **No ejecutar los seeds nuevos antes de migrar.** Ya incluyen los permisos de Periodontograma y los darían sin mirar los de historia clínica.
- La 22 da los permisos de Periodontograma a `dentist` solo si conserva los de historia clínica.

## Condiciones para empezar

- [ ] Revisión de Codex aprobada y autorización escrita.
- [x] Migraciones ensayadas en MariaDB 12.3.4 con datos ficticios, incluidos los cortes y la restauración.
- [ ] Ensayo con una copia restaurada de QA (paso 4).
- [ ] Commits enviados al repositorio e imagen creada fuera del VPS: `odonto-qa-api:<SHA>`.
- [ ] Paquete de la web compilado con `npm run build`, con `config/tesaia.php` incluido.
- [ ] Aviso a quienes usan QA.

## Pasos

`C` abrevia `docker compose -f /opt/odonto-qa/docker-compose.yml --env-file /etc/odonto-qa/qa.env`.

1. **Inventario, solo lectura.** Anotar la imagen actual (`docker ps`), la versión de la base y sus migraciones: `SELECT VERSION(), @@innodb_snapshot_isolation; SELECT name FROM migrations ORDER BY timestamp; SELECT code, name FROM clinic_roles;` El manual llama **Personal (reservado)** a `staff_future`.
   Buscar también hallazgos duplicados por doble clic. Si hay, corregirlos desde el Odontograma, no por SQL:
   ```sql
   SELECT clinic_id, paciente_id, pieza, superficie, finding_type_id, COUNT(*) n
   FROM odontograma_registros WHERE estado = 'active'
   GROUP BY 1, 2, 3, 4, 5 HAVING n > 1;
   ```
2. **Detener escrituras.** `php artisan down --secret=<valor>` en la web de QA y `C stop api`. Guardar el valor para el paso 12.
3. **Respaldo.** Usar `mariadb-dump --single-transaction --no-tablespaces --hex-blob --default-character-set=utf8mb4`, cifrarlo y guardar su `sha256`.
4. **Restaurarlo en una base aparte** y comparar las filas por tabla. No usar C ni el archivo qa.env durante el ensayo. Usar la imagen candidata con una cuenta limitada a la copia y un archivo independiente de variables del contenedor (DB_HOST, DB_PORT, DB_USERNAME, DB_PASSWORD y demás variables necesarias). Confirmar host y nombre de la copia antes de ejecutar en Bash.

   ```bash
   (
     set -eu
     : "${COPIA_ENV:?}" "${COPIA_DB:?}" "${IMAGEN:?}"
     case "$COPIA_DB" in tesaia_test_?*) ;; *) exit 1 ;; esac
     ensayo() { docker run --rm --env-file "$COPIA_ENV" -e DB_DATABASE="$COPIA_DB" "$IMAGEN" npm run "$@"; }
     ensayo db:migrate -- --database="$COPIA_DB" --confirm="$COPIA_DB"
     ensayo db:migrate -- --apply --database="$COPIA_DB" --confirm="$COPIA_DB"
     ensayo db:check
   )
   ```

   Comparar cantidades, importes y permisos con el inventario. Sin restauración comprobada, no seguir.
5. **Guardar la versión anterior de la web**, incluidas las dos carpetas `build/`: la de la aplicación y la de `public_html`.
6. **Configurar** `/etc/odonto-qa/qa.env`: `QA_API_IMAGE=odonto-qa-api:<SHA>` y `QA_CLINIC_DYNAMIC_MENU=0`. Copiar el `docker-compose.yml` nuevo.
7. **Ensayo sin cambios.** Debe indicar 4 pendientes:
   ```bash
   C run --rm --no-deps api npm run db:migrate -- --database=u548533417_odonto_qa --confirm=u548533417_odonto_qa
   ```
8. **Aplicar.**
   ```bash
   C run --rm --no-deps api npm run db:migrate -- --apply --database=u548533417_odonto_qa --confirm=u548533417_odonto_qa
   ```
   Si se corta, no editar la base. Verificar el último DDL y repetir el ensayo sin cambios. Las migraciones 19 a 22 admiten reintento tras confirmar sentencias completas de esta versión. Si la columna o FK de ciudad es incompatible, detener la actualización y comparar con el respaldo. No iniciar la API anterior con el esquema 21.
9. **Comprobar.** `C run --rm --no-deps api npm run db:check`: `21/21` y `clinic_permissions=18`. Por rol, 14, 10, 7 y 0, salvo que la plataforma haya editado roles.
10. **Publicar la API.** `C up -d` y `curl -fsS http://127.0.0.1:19132/`.
11. **Publicar la web**, con las dos carpetas `build/`. Dejar `MOSTRAR_PROXIMAS_INCORPORACIONES=false` o sin definir en su `.env`. Después: `php artisan config:clear`, `route:clear` y `view:clear`.
12. **Validar con la web cerrada**, entrando con el valor secreto del paso 2.
13. **Activar el menú por área.** `QA_CLINIC_DYNAMIC_MENU=1` y `C up -d`. Sin esto, una clínica sin Odontología ve menús que no puede abrir.
14. **Abrir.** `php artisan up`.

## Validación

- [ ] Ingreso, cambio de clínica y encabezado **Clínica: nombre**.
- [ ] Inicio sin **Próximas incorporaciones**. `/clinica/sedes`, `/clinica/recetas` y `/clinica/caja` dan 404.
- [ ] Guardar un paciente sin volver al ingreso.
- [ ] **Atender** un turno y finalizar la consulta.
- [ ] Odontograma: registrar y corregir un hallazgo, también con doble clic.
- [ ] Plan: un plan anterior conserva sus procedimientos, se puede agregar otro y se imprime.
- [ ] Periodontograma: crear, guardar, finalizar, comparar, anular e imprimir.
- [ ] **Doble clic** en **Crear borrador**: queda uno solo y no hay error 500.
- [ ] Recepción y una clínica sin Odontología no acceden a datos clínicos.
- [ ] Registros de la API sin errores 500 ni `errno 1020`, `1064` o `1213`.
- [ ] Buscar pacientes duplicados por el problema de sesión anterior.

Usar solo datos ficticios.

## Volver atrás

**Antes de abrir (paso 14):** detener la API, restaurar el respaldo en una base vacía, volver a `QA_API_IMAGE` anterior y a la web guardada.

**Después de abrir:** restaurar perdería lo cargado desde entonces. Corregir con una versión nueva.

En ningún caso ejecutar `down` ni dejar la API `3bb6c3f` sobre la base migrada.
