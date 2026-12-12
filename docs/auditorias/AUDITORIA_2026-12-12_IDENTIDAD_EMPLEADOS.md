# Auditoría independiente: identidad unificada y empleados

| | |
|---|---|
| Fecha | 2026-12-12 |
| Revisor | Claude (revisor independiente; no implementó lo auditado) |
| Alcance | API `3b46a01` (migración 15, `/clinic/employees`, `candidates.empleado_id`) · Frontend `6bc1ed6` (PersonaPicker, Empleados, «Vincular mi cuenta») · contexto Docker `e23e426`, `e7d2612`…`e155c82` |
| Rama | `a1` en ambos repositorios. Commits de AGY **locales, sin push** (api +2, front +4). Árboles limpios al empezar. |
| Entorno de prueba | `odonto-lab` (Docker, base `odontologia_lab`) con datos **sintéticos** propios. `odontologia_api_dev`, `odontologia_api_test` y `odontologia_restore_verif` no se modificaron (test solo se leyó, en transacción READ ONLY). |
| Correcciones | **Ninguna.** Este informe solo documenta. |

## 1. Resultado

**Recomendación: no desplegar todavía.**

La funcionalidad es correcta en lo esencial y la seguridad de fondo está bien resuelta:
- **Permisos:** un empleado **no** recibe permisos por estar registrado como empleado.
- **Aislamiento:** el aislamiento entre clínicas se cumple.
- **Duplicados:** los documentos duplicados y las carreras se resuelven en la base.
- **Errores:** los errores se mapean a 400/404/409/422 sin filtrar datos.

Pero hay cuatro condiciones previas al despliegue:

1. **H-01:** el código exige la migración 15. Sin ella, la búsqueda de duplicados da **error 500** al registrar personas.
2. **H-02:** la suite de Jest **no está en verde** (3 fallos).
3. **H-03:** la migración 15 no sigue el procedimiento del proyecto: falta en el manifiesto B5, no tiene verificación previa y su `down` destruye datos.
4. **H-04, H-06 y H-07:** decisiones funcionales pendientes del propietario:
   - qué pasa con el acceso al desactivar un empleado;
   - cómo vincular empleados heredados;
   - qué rol usa recepción.

## 2. Hallazgos

Severidad:
- **Alta:** rompe una función o bloquea el despliegue.
- **Media:** riesgo real o incumplimiento de un procedimiento del proyecto.
- **Baja:** mejora de robustez o de experiencia de uso.
- **Informativa:** contexto o decisión de diseño.

| ID | Sev. | Hallazgo |
|---|---|---|
| H-01 | **Alta** | Dependencia de despliegue: sin migración 15, la búsqueda de duplicados responde 500 |
| H-02 | **Media** | Jest con 3 pruebas fallidas (2 por la migración 15, 1 prueba con fecha caducada) |
| H-03 | **Media** | Migración 15: fuera del manifiesto B5, sin verificación previa, `down` destructivo |
| H-04 | **Media** | Desactivar un empleado no le quita el acceso al sistema |
| H-05 | **Media** | Empleados sin pruebas automatizadas (API ni Laravel) |
| H-06 | **Media** | No se puede vincular un empleado existente con una persona; el cambio se ignora en silencio |
| H-07 | **Media** | No existe un rol operativo para recepción |
| H-08 | Baja | El PersonaPicker muestra un error de búsqueda como «sin coincidencias» |
| H-09 | Baja | Desactivar pacientes, profesionales y empleados no pide confirmación |
| H-10 | Baja | Altas de empleados y vínculos de cuenta sin evento de auditoría |
| H-11 | Baja | Formato de lista distinto en `/clinic/employees` |
| H-12 | Baja | La búsqueda manual del PersonaPicker no cubre una palabra ni nombres compuestos |
| H-13 | Info | La migración 15 revierte la decisión D-P5 de la migración 06 |
| H-14 | Info | Agenda: el 400 que vio AGY se explica por el contrato (`from`/`to` con zona) |
| H-15 | Info | Laboratorio Docker: observaciones menores |
| P-1/P-2 | Pend. | Hallazgos anteriores siguen abiertos (Menu/MenuRol/GrupoMenu; `security_events.invitation_id`) |

### H-01 · Alta · El código exige la migración 15; sin ella, el alta de personas falla con 500

- **Dónde:**
  - `src/organizacion/entities/clinic-employee.entity.ts`: la columna `persona_id` ahora se mapea.
  - `src/clinica/personas.service.ts:237`: `withRoles()` consulta `clinic_employees.persona_id`.
  - `src/clinica/schema-missing.interceptor.ts:24`: solo traduce `ER_NO_SUCH_TABLE`.
- **Qué pasa:**
  - `GET /clinic/personas/candidates` es la búsqueda de posibles duplicados que usan los formularios de Pacientes, Profesionales y Empleados.
  - En una base sin la migración 15, esa búsqueda ejecuta `SELECT … persona_id FROM clinic_employees` y MySQL responde `ER_BAD_FIELD_ERROR`.
  - El interceptor no traduce ese error, así que el usuario recibe **500**. Ocurre en cuanto hay al menos una coincidencia.
  - El PersonaPicker (H-08) lo muestra como «sin coincidencias». Eso invita a registrar a la persona otra vez.
- **Reproducción (solo lectura):**
  - `odontologia_api_test` tiene 14 migraciones aplicadas.
  - `SELECT persona_id FROM clinic_employees WHERE 1=0` → `ER_BAD_FIELD_ERROR`.
  - El laboratorio sí tiene la migración 15 aplicada (15 migraciones; la tabla coincide con la migración).
- **Impacto:**
  - Cualquier entorno que reciba este código antes que la migración queda afectado: el entorno local tradicional con `test` y el VPS.
  - Si se reconstruye la API local con este código, el alta de pacientes con coincidencias falla.
- **Sugerencia (para aprobar, no aplicada):**
  - Fijar el orden de despliegue: primero migración y respaldo, después el código.
  - Aplicar la 15 en `test` con el procedimiento `aplicar-XX-test.ts`.
  - Opcional: que el interceptor trate también `ER_BAD_FIELD_ERROR` como 503.

### H-02 · Media · Jest: 3 pruebas fallidas

Resultado: `npx jest`: 59 suites; **2 fallidas**, 56 OK y 1 omitida. 808 pruebas: **3 fallidas**, 789 OK y 16 omitidas. El handoff anterior registraba 0 fallas.

| Prueba | Causa |
|---|---|
| `src/database/tests/tenant-schema.spec.ts:677` «índices de la metadata…» y `:921` «clinic_employees: columnas…» | Comparan la entidad con el DDL de la migración 06. La entidad ganó `persona_id` y el índice `uq_clinic_employees_clinic_persona`, pero la prueba no se actualizó para la migración 15. **Introducido por `3b46a01`.** |
| `src/clinica/clinica.validation.http.spec.ts:226-272` «acepta fechas de hoy y ayer en Paraguay, y rechaza futuras» | La prueba fija «hoy = 2026-12-10» con `jest.spyOn(personValidators, 'todayParaguay')`. `isValidBirthDateParaguay` llama a la función **dentro del mismo módulo** (`person.validators.ts:66`), así que el espía no tiene efecto y se usa la fecha real. Pasó el 10/12 y falla desde el 11/12, porque «2026-12-11» ya no es futura. **El validador es correcto; el defecto está en la prueba** (introducido en `7a2d3ad`). |

**Laravel:** 230/230 OK. **JavaScript:** 21/21 OK. No hay pruebas nuevas en ninguno de los dos para lo auditado (ver H-05).

### H-03 · Media · La migración 15 no sigue el procedimiento de las migraciones 01–14

Archivo: `src/database/migrations/1800000000015-ClinicEmployeesPersona.ts`.

- **`up` (línea 21):** no tiene verificación previa (por ejemplo, que `persona_id` no exista y que `clinic_personas` exista). Las migraciones 01–14 abortan antes del DDL si el estado no es el esperado.
- **`down` (línea 31):** borra `persona_id` **sin verificar que esté vacía**, así que pierde todos los vínculos entre empleado y persona. Las demás migraciones solo bajan con tablas vacías.
- **Manifiesto:** no se agregó a `baseline.registry.ts` (regla B5). `src/database/tests/registry.spec.ts:121` sigue esperando 14 migraciones, por eso esa prueba no falla. La entidad descrita en el registro tampoco tiene la columna nueva.
- **Respaldo:** no hay un script `aplicar-15` con respaldo previo verificado como los anteriores. Se desconoce cómo se aplicó en el laboratorio.

### H-04 · Media · Desactivar un empleado no le quita el acceso

- **Dónde:** `src/clinica/employees.service.ts:145-155` (`setStatus`) solo cambia `clinic_employees.status`.
- **Reproducción (escenario J):**
  1. Se desactiva la ficha laboral de una empleada que tiene cuenta.
  2. `GET /clinic/context` con su sesión sigue respondiendo **200**.
- **Por qué importa:**
  - La pantalla no lo advierte. Quien desactiva a una persona que dejó la clínica puede creer que le quitó el acceso.
  - El acceso real se revoca en la **membresía**, desde Plataforma («Revocar acceso»).
  - Hoy el riesgo es acotado, porque el rol «Personal» no tiene permisos. Pero si la cuenta tuviera además «Administrador de clínica», conservaría todo.
- **Decisión del propietario:**
  - Opción A: avisar en pantalla.
  - Opción B: ofrecer revocar la membresía en el mismo paso.
  - Opción C: impedir desactivar mientras haya una cuenta vinculada.
  - Por ahora, el manual lo explica.

### H-05 · Media · Empleados sin pruebas automatizadas

- `3b46a01` no agrega pruebas de `EmployeesService` ni HTTP de `ClinicEmployeesController`.
- `6bc1ed6` no agrega pruebas de `EmpleadosController` (Laravel) ni de `PersonaPicker.vue`.
- La cobertura de este informe (§3) viene de pruebas manuales en el laboratorio, que no quedan en la suite.

### H-06 · Media · No se puede vincular un empleado existente con una persona

- **Dónde:**
  - `UpdateEmployeeDto` (`src/clinica/dto/clinica.dto.ts:463`) no acepta `persona_id`: `PATCH {persona_id}` responde 400.
  - En `employees.service.ts:112`, `PATCH {persona:{…}}` sobre un empleado **sin** persona se ignora: responde **200** sin cambios.
- **Reproducción (escenario J):**
  1. Se crea un empleado heredado, sin `persona_id`.
  2. `PATCH /clinic/employees/:id {persona}` → 200, y la persona sigue en `null`.
  3. `PATCH {persona_id}` → 400.
- **Consecuencia:**
  - Lo informado como «vinculación de empleado con persona existente» funciona **solo al crear**.
  - Los empleados anteriores a la migración 15 quedan como «Sin persona vinculada» hasta que se decida cómo vincularlos. La pantalla de edición no ofrece el selector.

### H-07 · Media · No hay rol operativo para recepción

- **Dónde:**
  - Matriz real del laboratorio: 19 asignaciones; `staff_future` sin permisos.
  - `resources/js/Pages/Plataforma/Clinicas/Show.vue:31`: la invitación solo ofrece «Administrador de clínica» y «Odontólogo».
- **Efecto:** una recepcionista con cuenta y rol «Personal» ve «Tu rol en esta clínica todavía no tiene módulos habilitados». Para dar turnos y registrar pacientes hoy necesita **Administrador de clínica**, que además permite:
  - gestionar profesionales, empleados y horarios;
  - ver el equipo de la clínica.
  - No da acceso a datos clínicos.
- **Etiquetas inconsistentes:** el mismo rol se llama «Personal» en la clínica (`useClinic.js:10`) y «Personal administrativo (futuro)» en Plataforma.
- **Decisión del propietario:**
  - Opción A: crear un rol de recepción (pacientes y agenda, sin profesionales, empleados ni configuración).
  - Opción B: aceptar el rol de administrador para recepción.
  - El manual de recepción documenta la situación actual sin inventar un rol.

### H-08 · Baja · El PersonaPicker muestra un error de búsqueda como «sin coincidencias»

- **Dónde:** `resources/js/Components/Clinica/PersonaPicker.vue:54`. El `catch {}` vacía los candidatos ante cualquier error (403, 500, red).
- **Riesgo:** la base impide duplicar **documentos** (escenario G), pero no a personas **sin documento**. Con la búsqueda caída, alguien puede registrar otra vez a «Juan Martínez».
- **Sugerencia:** mostrar «No se pudo comprobar si la persona ya existe».

### H-09 · Baja · Desactivar con un solo clic

- **Dónde:** `Empleados/Index.vue:106`, `Pacientes/Index.vue:54`, `Profesionales/Index.vue:42`.
- **Qué pasa:** el ícono de desactivar actúa sin confirmación. Es reversible («Activar»), pero se activa por error con facilidad. Durante la auditoría, un clic automatizado mal dirigido desactivó a una paciente sintética, que se reactivó enseguida.

### H-10 · Baja · Sin auditoría de empleados

- **Qué falta:** registrar un empleado, vincularle una cuenta o desactivarlo no genera `security_events`. En cambio, roles, membresías e invitaciones sí se auditan.
- **Por qué importa:** vincular una cuenta a una ficha laboral es un dato de identidad relevante, aunque no otorga permisos.

### H-11 · Baja · Formato de lista distinto

- `/clinic/employees` responde `{items, meta:{total,page,limit,totalPages}}` (`employees.service.ts:201`).
- `/clinic/patients` y `/clinic/professionals` responden `{data, total, page, limit, totalPages}`.
- No rompe nada hoy, porque cada pantalla conoce su formato, pero es una trampa para integraciones.

### H-12 · Baja · Búsqueda manual del PersonaPicker

`PersonaPicker.vue:79-93`:
- **Una sola palabra:** «Gómez» no busca nada y no avisa.
- **Nombres compuestos:** «María José González» se divide en nombre «María» y apellido «José González». Como la búsqueda exige coincidencia exacta, no encuentra a «María José» «González».
- **Funciona bien:** buscar por documento.
- **Mientras se completa el formulario:** la búsqueda automática usa los campos nombre y apellido por separado, así que no tiene este problema.

### H-13 · Informativa · Cambio de diseño

La migración 06 documentaba la decisión D-P5: el empleado sin `persona_id`, que vendría «en una migración posterior». La 15 la concreta con `UNIQUE(clinic_id, persona_id)`, es decir, **una ficha laboral por persona y clínica**. El cambio de cargo se hace editando la ficha. Conviene registrar esta decisión en los documentos de diseño.

### H-14 · Informativa · Contrato de la agenda: el 400 que vio AGY

- **Contrato:** `GET /clinic/appointments` exige `from` y `to` en **ISO 8601 con zona horaria** (`AppointmentsQueryDto`, `src/clinica/dto/clinica.dto.ts`). El rango máximo es de 42 días (`APPOINTMENT_RANGE_INVALID`).
- **Laravel:** `AgendaController.php:95` usa `desde`/`hasta` como variables internas, pero envía `from`/`to`.
- **Comprobado:**

  | Llamada | Resultado |
  |---|---|
  | `desde`/`hasta` | 400 |
  | `from`/`to` sin zona | 400 |
  | Rango de 62 días | 400 |
  | `from=2026-12-21T00:00:00-03:00&to=2026-12-22T00:00:00-03:00` | **200**, el odontólogo ve su turno |
  | El mismo odontólogo pidiendo la agenda de otro profesional | 403 |

- **Detalle menor:** un odontólogo **sin** ficha profesional vinculada recibe 200 con lista vacía incluso con un rango de 62 días (la validación del rango ocurre después).

### H-15 · Informativa · Laboratorio Docker

- `docker-compose.odonto-lab.yml:8`: `mysql_native_password` está obsoleto en MySQL 8.4 o superior. Funciona en 8.0.40.
- `APP_NAME: "OdontoNex Lab"` y la interfaz muestran «OdontoNex». El nombre comercial sigue **pendiente**.
- Aislamiento correcto:
  - MySQL no se publica al equipo;
  - puertos solo en `127.0.0.1`;
  - el usuario del laboratorio solo tiene privilegios sobre `odontologia_lab`.

### Pendientes anteriores, siguen abiertos y sin corregir

- **P-1:** las entidades `Menu`, `MenuRol` y `GrupoMenu` no tienen tabla. `MenuRolGuard` daría 500 en las rutas heredadas a usuarios con `rol_id`. Ver `docs/database/modelo/INFORME_CONSISTENCIA.md`.
- **P-2:** `security_events.invitation_id` es una FK simple entre tablas por clínica.

## 3. Pruebas ejecutadas

### 3.1 Suites automáticas

| Suite | Resultado |
|---|---|
| API Jest | 808 pruebas: **789 OK, 3 fallidas, 16 omitidas** (H-02) |
| Laravel `php artisan test` | **230 OK**, 0 fallidas |
| JavaScript `npm run test:js` | **21/21** |
| `tsc --noEmit` (API) · `npm run build` (Vite) | OK · OK |

### 3.2 Escenarios funcionales en `odonto-lab` (API, datos sintéticos)

- **Datos:**
  - Clínicas sintéticas «Demo Norte», «Demo Sur» y «Demo Centro».
  - Cuentas `@odonto-lab.invalid`:
    - administradora que también es odontóloga;
    - odontólogo;
    - empleada con rol «Personal»;
    - administrador de otra clínica;
    - administradora de plataforma.
  - Contraseñas generadas al azar, guardadas solo en `.ai-local/secrets/`, sin publicar.
- **Corridas:** dos rondas, con 80 verificaciones cada una. La última dio **76 OK**. Las 4 diferencias **no son defectos**:
  - 2 son residuos de la ronda anterior (cuentas ya vinculadas, 409 correcto);
  - 1 es una regla de negocio (no se marca asistencia antes de la hora del turno);
  - 1 es H-06.

| Esc. | Qué se comprobó | Resultado |
|---|---|---|
| A | Alta de paciente nuevo; la búsqueda por CI sin puntos lo encuentra | OK |
| B | Profesional a partir de un paciente (misma persona, dos roles); un segundo profesional con la misma persona → 409 | OK |
| C | Empleado a partir de un paciente; `candidates.empleado_id`; segunda ficha laboral → 409; código repetido sin distinguir mayúsculas → 409 **sin dejar una persona huérfana** | OK |
| D | Vincular la propia cuenta como profesional; la misma cuenta en dos profesionales → 409 | OK |
| E | Empleado sin cuenta; validaciones: sin persona → 400, persona de otra clínica o inexistente → 404, nombre con dígitos → 400, código con espacios → 400, id no numérico → 400, id inexistente → 404 | OK |
| F | Empleada con cuenta y rol «Personal»: entra a la clínica con **permisos vacíos** y recibe **403** en pacientes, ficha clínica, odontograma, tratamientos, empleados y agenda. La misma cuenta en dos empleados → 409; membresía de otra clínica → 422 | OK. **El registro laboral no otorga permisos.** |
| G | CI duplicada (`4567890`, `4.567.890`, `" 4567890 "`) → 409 en pacientes y empleados. El mismo número con otro tipo de documento, o en otra clínica, se acepta por diseño | OK |
| H | Dos homónimos sin documento se registran; la búsqueda avisa de ambos sin importar tildes ni mayúsculas | OK |
| I | Otra clínica: ver, editar o desactivar un empleado ajeno → **404** sin revelar que existe; reutilizar una persona ajena → 404; encabezado de otra clínica → 403; búsqueda y listas sin datos ajenos | OK |
| J | Desactivar conserva la persona y su ficha de paciente; aparece en el filtro de inactivos; estado inválido → 400. **No revoca el acceso (H-04).** Edición de un empleado heredado (H-06) | OK, con hallazgos |
| K | Turno con el profesional correcto; contrato de la agenda (H-14); la consulta asociada al turno queda a nombre del profesional vinculado; el odontólogo no ve la agenda de otro → 403 | OK |
| L | Contexto, pacientes, profesionales, configuración de agenda, catálogo, odontograma, tratamientos y disponibilidad → 200 | OK |
| Carreras | Dos altas simultáneas de la misma persona como empleado, dos empleados con la misma cuenta, dos pacientes con la misma CI → siempre **201 + 409** (nunca 500 ni duplicado) | OK |

### 3.3 Interfaz (Chrome headless sobre el laboratorio)

- **Pantallas:** se recorrieron todas con cada rol y se tomaron 30 capturas, que usa el manual.
- **Flujo completo de Empleados por la interfaz:**
  1. Buscar persona → «Seleccionar» → «Sí, reutilizar persona» (confirmación explícita).
  2. Registrar → «Empleado registrado.».
  3. Editar → «Empleado actualizado.».
  4. Desactivar → «Empleado desactivado.».
  5. Validación en español sin enviar el formulario.
- **Vista de recepción:** con rol «Personal», el menú queda vacío y Pacientes muestra «Sin permiso».

## 4. Lo que quedó bien (verificado)

- **Permisos:**
  - El registro laboral y la vinculación de una cuenta **no** crean usuarios, membresías ni permisos.
  - Los guards no consultan `clinic_employees`.
  - Leer empleados exige `clinic.members.read`; escribir exige `clinic.professionals.write`. Ambos son solo de `clinic_admin`.
- **Integridad:**
  - FK compuesta `(clinic_id, persona_id) → clinic_personas(clinic_id, id)`.
  - `UNIQUE(clinic_id, persona_id)`, con NULL permitido para los empleados heredados.
  - Unicidad de código y de cuenta por clínica.
  - El alta corre en una transacción: un 409 no deja una persona huérfana.
- **Errores:** códigos estables (`EMPLOYEE_EXISTS`, `EMPLOYEE_CODE_EXISTS`, `EMPLOYEE_MEMBERSHIP_TAKEN`, `EMPLOYEE_MEMBERSHIP_INVALID`, `PERSONA_DOCUMENT_EXISTS`). Nunca 500 en las pruebas (salvo H-01 fuera del laboratorio).
- **Datos personales:**
  - Las respuestas solo incluyen la persona de la misma clínica.
  - El PersonaPicker solo consulta la clínica actual y pide confirmación antes de reutilizar a alguien.
  - El aviso de la interfaz aclara que reutilizar a una persona no otorga acceso.
- **Validación:** nombres Unicode en el DTO de empleado (reutiliza `PersonaDataDto`) y en Laravel (`NombrePersona`).

## 5. Escenarios no comprobados

- La migración 15 no se ejecutó en ninguna base fuera del laboratorio.
- Su `down` no se probó: es destructivo y no hay base desechable con datos.
- No se probó el despliegue ni el VPS (fuera de alcance; prohibido).
- No se repitieron esta vez la invitación real por correo, la activación ni la recuperación de contraseña. Se verificaron el 10/12 y esta etapa no los modificó.
- No se revisaron las pantallas nuevas en celular (360 px) ni en modo oscuro.
- No se revisaron los formularios heredados de Admin.
- No se probaron cargas grandes, la paginación con más de 20 empleados ni la búsqueda con caracteres especiales en la lista de empleados.
- No se probaron el reinicio de contenedores, la persistencia de volúmenes ni los respaldos del laboratorio.

## 6. Datos que dejó la auditoría en el laboratorio

- **Qué se agregó:**
  - En `odontologia_lab` (y solo ahí): 5 cuentas sintéticas (`@odonto-lab.invalid`) y las clínicas `demo-norte`, `demo-sur` y `demo-centro`.
  - Pacientes, profesionales, empleados, turnos y una atención clínica ficticios.
- **Qué no se tocó:** las clínicas `lab-a` y `lab-b` de AGY.
- **Scripts y resultados:** en `.ai-local/scripts/auditoria-*` y `.ai-local/auditoria-12-12/`, fuera de Git.
- **Limpieza:** se pueden eliminar con `down -v` del laboratorio (requiere autorización) o conservarlos como datos de demostración.

---

# Revisión final de la remediación (12/12/2026, tarde)

| | |
|---|---|
| Commits revisados | API `5e024e2` (H-01..H-12) · Frontend `02639c7` (H-04..H-12). Se suman a `e23e426`, `3b46a01`, `e7d2612`…`6bc1ed6`. **Todos locales, sin push.** |
| Método | Revisión del código; suites completas; migraciones 01→16 ejecutadas de verdad sobre MySQL **efímero** (contenedor desechable); escenarios por API e interfaz en `odonto-lab` con datos sintéticos. |
| Laboratorio | `api`, `web` y `nginx` se reconstruyeron desde HEAD. Las imágenes anteriores eran de 2 minutos antes de los commits. Los datos persistieron: conteos idénticos antes y después. |
| Bases intocadas | `odontologia_api_dev`, `odontologia_api_test` y `odontologia_restore_verif`: sin cambios. |
| Correcciones | Ninguna. Solo documentación. |

## R.1 Estado de H-01 a H-12

| ID | Estado | Evidencia |
|---|---|---|
| H-01 | **Cerrado** | `schema-missing.interceptor.ts` traduce también `ER_BAD_FIELD_ERROR` a 503 genérico, con prueba unitaria. El controlador de `candidates` usa el interceptor. Ver además D-02: no hay verificación del esquema al arrancar. |
| H-02 | **Cerrado** | Jest **59 suites OK, 1 omitida; 799 OK, 16 omitidas, 0 fallidas**. Se repararon `tenant-schema.spec` y `clinica.validation.http.spec`. |
| H-03 | **Cerrado** | 15 y 16 están en `baseline.registry.ts`, y `registry.spec` espera 16. En MySQL efímero se comprobó la migración 15: aborta sin `clinic_personas`, es idempotente, el `down` aborta con vínculos, revierte limpio sin ellos y se reaplica. FK compuesta y `UNIQUE` verificadas. Total: 15/15 verificaciones. |
| H-04 | **Cerrado, con hallazgo nuevo N-01** | La decisión es obligatoria: sin `revoke_membership` → 422 `EMPLOYEE_REVOKE_DECISION_REQUIRED`. `false` conserva el acceso; `true` revoca la membresía y los roles e incrementa `authz_version` (membresía y usuario), igual que la revocación de plataforma. El token anterior pasa a 401 y queda el evento `membership.revoked`. Reactivar la ficha **no** restaura el acceso. La interfaz exige elegir antes de confirmar. |
| H-05 | **Cerrado** | 7 pruebas en `employees.service.spec.ts` y 5 en `tests/Feature/Clinica/EmpleadosTest.php`. Falta una prueba HTTP de la matriz de `receptionist` (ver N-05). |
| H-06 | **Cerrado** | `PATCH {persona_id}` vincula un empleado antiguo (200). Las demás combinaciones: reasignar → 409; persona que ya es empleada → 409; persona de otra clínica → 404; `{persona}` sin persona vinculada → 400 explícito. La interfaz muestra el buscador y el aviso al editar un empleado antiguo. |
| H-07 | **Parcial: abierto en la interfaz (N-02)** | En la API, migración 16: `receptionist` con 7 permisos mínimos, sin `records`, `members`, `professionals.write`, `settings`, `override_schedule` ni `patients.manage`. Verificado 34/34 entre permitidos y denegados. **No se puede asignar desde la web.** |
| H-08 | **Cerrado** | El PersonaPicker distingue un error («No se pudo comprobar…») de la ausencia de resultados («No se encontraron coincidencias…»). |
| H-09 | **Cerrado** | Pacientes y profesionales piden confirmación con `ConfirmDialog` (registrado en `app.js` y en el layout). Empleados abre su propio diálogo. Verificado en la interfaz, sin confirmar. |
| H-10 | **Cerrado** | Eventos `employee.created`, `persona_linked`, `membership_linked/unlinked` y `status_changed`. 40 eventos revisados: **sin datos personales** (solo ids y estados). |
| H-11 | **Cerrado** | `/clinic/employees` devuelve `{data,total,page,limit,totalPages}`. Laravel está adaptado. |
| H-12 | **Cerrado** | La búsqueda libre `q` encuentra por una palabra, por nombre compuesto, sin tildes ni mayúsculas y por documento con puntos. Detalles: con 1 carácter no busca; `%` y `_` están escapados; máximo 10 resultados; más de 100 caracteres → 400; otra clínica → 0 resultados. |

## R.2 Hallazgos nuevos

| ID | Sev. | Hallazgo |
|---|---|---|
| N-01 | **Alta** | Un administrador de clínica puede revocar el acceso de **cualquier** miembro, incluido el suyo, a través de Empleados |
| N-02 | **Alta** | El rol Recepción no se puede invitar ni agregar desde la interfaz web (H-07 incompleto) |
| D-01 | **Alta (despliegue)** | Una base nueva no puede completar las migraciones: falta el catálogo de permisos versionado |
| D-02 | **Media (despliegue)** | No hay procedimiento versionado de migraciones ni verificación del esquema al arrancar |
| D-03 | **Media (despliegue)** | `docker-compose.odonto-lab.yml` y `.env.odonto-lab.example` no están en ningún repositorio |
| N-03 | Baja | La **×** del rol «Personal administrativo (futuro)» falla: la API no permite quitarlo |
| N-04 | Baja | Textos: la tarjeta «Pacientes» de recepción menciona «fichas clínicas»; el modal de invitación tiene «Volver al inicio» |
| N-05 | Baja | Sin pruebas HTTP de la matriz de permisos de `receptionist` |
| N-06 | Info | `ER_BAD_FIELD_ERROR` → 503 también puede ocultar un error de programación como «módulo no habilitado» (queda en el log) |
| N-07 | Info | La API local tradicional escucha en `0.0.0.0:9132`, no solo en loopback. Ya era así; no lo cambió esta etapa. |

### N-01 · Alta · Revocación de accesos ajenos vía Empleados

- **Dónde:**
  - `src/clinica/employees.service.ts`:
    - `assertMembership` acepta cualquier membresía activa de la clínica;
    - `setStatus` revoca la membresía vinculada si `revoke_membership=true`.
  - La única exigencia es `clinic.professionals.write` (`clinic_admin`).
- **Reproducción (`odonto-lab`, cuentas descartables):**
  1. Como `clinic_admin`, crear un empleado con la `membership_id` de un **odontólogo** y desactivarlo con `revoke_membership=true` → la membresía queda `revoked` y el odontólogo pasa a recibir **401** en el odontograma.
  2. Un segundo administrador vincula **su propia** membresía y hace lo mismo → se revoca a sí mismo (401). Una clínica podría quedar sin administración.
- **Por qué importa:**
  - Antes, revocar un acceso era exclusivo de la plataforma (`ClinicMembersService.revoke`).
  - Ahora un administrador de clínica puede revocar a odontólogos y a otros administradores. No es una escalada de privilegios para obtener datos, pero sí amplía la autoridad del rol más allá de la matriz aprobada.
- **Sugerencia (requiere autorización; no aplicada):** permitir vincular o revocar solo membresías cuyos roles activos sean `receptionist` o `staff_future`, y nunca la del propio actor. Alternativa: que esta revocación solo exista en Plataforma.
- **Mientras tanto:** el manual indica usar «Revocar» solo con personal administrativo.

### N-02 · Alta · Recepción no se puede asignar desde la web

- **Dónde:**
  - `frontend/app/Http/Controllers/Plataforma/ClinicaController.php:33`: `INVITABLE_ROLES = ['clinic_admin','dentist']`. Valida `role_codes.*` (además `max:2`) y el `role_code` de «agregar rol».
  - `frontend/resources/js/Pages/Plataforma/Clinicas/Show.vue:90`: `ASSIGNABLE` no incluye `receptionist`.
  - Solo `ROLE_LABEL` (línea 31) se actualizó, por eso la casilla aparece.
- **Reproducción:**
  1. Plataforma → «Invitar» → correo ficticio, marcar Recepción → «Enviar invitación».
  2. El modal queda abierto, sin mensaje visible, y **no se crea** la invitación (0 filas en `clinic_invitations`).
  3. En «Personal» no existe «+ Recepción».
- **Nota:** la API sí lo acepta. En la prueba se otorgó el rol con `POST /platform/clinics/:id/members/:m/roles`.
- **Sugerencia:** agregar `receptionist` a `INVITABLE_ROLES` (y revisar `max:2`) y a `ASSIGNABLE`, con prueba Feature.

### D-01 · Alta (despliegue) · Base nueva: la migración 16 falla y no hay matriz de permisos versionada

- **Prueba:** MySQL 8.0.40 efímero, runner oficial de TypeORM, 01→16.
- **Resultado:**
  - Se aplican 01..15.
  - 16 aborta con *«falta el permiso clinic.patients.read en clinic_permissions»*. La transacción se revierte y no queda el rol a medias.
- **Causa:**
  - `src/database/seeds/roles.seed.ts` solo crea los roles y `clinic.members.read`.
  - Los demás permisos (`patients.*`, `professionals.*`, `appointments.*`, `records.*`, `settings.write`) y la matriz de 19 asignaciones solo existen en scripts **no versionados** (`.ai-local/scripts/sembrar-permisos-*-test.ts`).
- **Consecuencia:**
  - En el servidor privado no se pueden completar las migraciones en orden.
  - Aun saltando la 16, nadie tendría permisos operativos.
  - `dependsOnOrders: [5]` de la 16 no refleja esta dependencia de datos.
- **Sugerencia:** versionar el catálogo completo (seed o migración de datos idempotente) y definir el orden: migraciones 01–15 → seed del catálogo → 16. Otra opción es que la 16 cree los permisos que necesita.

### D-02 · Media (despliegue) · Sin procedimiento de migraciones ni verificación al arrancar

- **Runner:** `data-source.ts` mantiene el `DataSource` de migraciones **bloqueado** a propósito. No hay script en `package.json` ni en el `Dockerfile`, y no está documentado cómo se aplicaron la 15 y la 16 en el laboratorio.
- **Arranque:** la API arranca contra cualquier esquema (`migrationsRun: false`, sin control). Un esquema viejo solo se nota como 503 en las rutas afectadas. Esto es lo pedido en H-01 como contención, pero no impide arrancar el código nuevo con un esquema incompatible.
- **Sugerencia:**
  - un comando versionado de migración con respaldo previo (como `aplicar-XX-test.ts`);
  - una verificación al arrancar que compare la tabla `migrations` con `EXPECTED_BASELINE_MIGRATIONS` y aborte si falta alguna.

### D-03 · Media (despliegue) · Orquestación fuera de Git

`sistema-odontologico/` no es un repositorio. Por eso `docker-compose.odonto-lab.yml` y `.env.odonto-lab.example` no se versionan ni se revisan, aunque son la base del despliegue privado.

## R.3 Pruebas

| Suite | Resultado |
|---|---|
| NestJS Jest (completa) | **59 suites OK, 1 omitida; 799 OK, 16 omitidas, 0 fallidas** |
| TypeScript `tsc --noEmit` | OK |
| Laravel `php artisan test` | **235 OK** (2063 aserciones) |
| JavaScript `npm run test:js` | **21/21** |
| Vite `npm run build` | OK |
| Migraciones 01→16 en MySQL efímero | 15/15 verificaciones (incluye el fallo esperado de D-01) |

**Escenarios en `odonto-lab`** (`.ai-local/auditoria-12-12/final-resultado.json`, `recepcion-agenda.json`):

- **Recepción, 34/34:** 28 en la primera corrida. Las 6 de agenda y edición fallaron por mi prueba: un día no hábil y un DTO incompleto. Se repitieron con un lunes y el DTO completo: 6/6.
  - contexto con exactamente 7 permisos;
  - **permitido:** pacientes (ver, registrar, editar), profesionales y horarios (ver), agenda completa, disponibilidad, búsqueda, y dar, confirmar, reprogramar y cancelar turnos de otro profesional;
  - **denegado (403):** desactivar pacientes, ficha, antecedentes, consultas, odontograma, hallazgos, tratamientos, diagnósticos, planes, empleados, miembros, alta de profesionales, horarios, configuración de agenda y endpoints de plataforma;
  - turno con excepción de horario → 422 (sin `override_schedule`);
  - otra clínica → 403.
  - **No probado en vivo:** «Asistió/Ausente». Usa `appointments.write`, que el rol tiene, pero exige que llegue la hora del turno.
- **Búsqueda `q`:** 10/10.
- **Empleados (H-04, H-06, H-10, H-11):** 17/17. Tres aparecían como «falla» por un error de comparación de mi script; los valores obtenidos coinciden con lo esperado.
- **Escalada (N-01):** 3 verificaciones. El vínculo de la cuenta se acepta (201) y las otras 2 confirman el hallazgo: revocar a un odontólogo y revocarse a sí mismo.
- **Regresión clínica:** el odontólogo accede a ficha, odontograma, tratamientos y catálogo, y crea un diagnóstico. La administradora y odontóloga abre la ficha de un paciente registrado por recepción.
- **Regresión A–L original:** 70/81. Las 11 diferencias se deben al estado acumulado de rondas anteriores en «Demo Norte» (cuentas ya vinculadas → 409 correcto) y a su encadenamiento. **No son regresiones**; K y L se cubrieron de nuevo con datos frescos.
- **Interfaz (Chrome sin ventana):**
  - diálogos de desactivación (con y sin cuenta), confirmación de paciente, vínculo de un empleado antiguo, búsqueda por una palabra y sin resultados;
  - inicio, pacientes, agenda y ficha bloqueada para recepción;
  - invitación con Recepción (N-02).
  - Ninguna acción destructiva confirmada: verificado en la base.

## R.4 Revisión de despliegue

| Verificación | Resultado |
|---|---|
| 15 y 16 registradas y ejecutables en orden | Registradas: sí. Ejecutables en orden en una base **nueva**: **no** (D-01). En el laboratorio, ya sembrado: aplicadas. |
| El código nuevo no arranca contra un esquema incompatible | **No se cumple** (D-02). Hay contención 503 por ruta, no bloqueo al arrancar. |
| Secretos no versionados | OK: ningún `.env`, clave, `.sql` ni `.sqlite` en Git. `.dockerignore` excluye `.env*` y `.ai-local`; las imágenes no contienen `.env`. Los secretos del laboratorio están en `.ai-local/secrets`. |
| Persistencia Docker | OK: reconstrucción de `api`, `web` y `nginx` con conteos idénticos; volumen MySQL y SQLite de Laravel conservados; Laravel «Nothing to migrate». |
| Sin dependencias de `odontologia_api_test` | OK en el código de ejecución. Solo aparece en la lista permitida de scripts locales (`assert-local-target.ts`) y en un comentario de uso. |
| Sistema tradicional disponible | OK: Laravel 8100, API 9132, Mailpit 8025 y MySQL 3306 responden. Sus `.env` no cambiaron (07/12 y 28/11). Puertos sin conflicto con 18100, 19132 y 18025. |
| NFS, Minecraft, Hostinger | Sin cambios. Los commits sin push solo tocan Dockerfiles, `.dockerignore`, `nginx.conf` y `entrypoint.sh` de la app. |

## R.5 Recomendación

**REQUIERE CORRECCIÓN.**

**Antes del push**, son cambios funcionales chicos que requieren autorización:

1. **N-02:** permitir Recepción en `INVITABLE_ROLES` y `ASSIGNABLE`, con prueba Feature.
2. **N-01:** limitar la revocación vía Empleados a membresías de personal administrativo, nunca la propia. Alternativa: dejarla solo en Plataforma.

**Antes del despliegue privado:**

1. **D-01:** catálogo de permisos versionado y orden de migración y seed definido.
2. **D-02:** comando de migración con respaldo y verificación del esquema al arrancar.
3. **D-03:** versionar la orquestación (sin secretos).

El resto (H-01..H-06, H-08..H-12) está cerrado y verificado. El manual 2.1 documenta el comportamiento real, incluidos los avisos de N-01 y N-02.

---

# Revisión de N-01, N-02 y D-01..D-03 (12/12/2026, noche)

| | |
|---|---|
| Commits revisados | API `7cfdafa`, Frontend `3803b3d`. Locales, sin push. Los anteriores se conservan intactos. |
| Método | Revisión de código; suites completas; migraciones sobre MySQL **efímero** (bases nueva, con la 16 vieja, personalizada e incompleta); imagen real de la API en modo producción; laboratorio reconstruido **desde el compose versionado**; escenarios por API e interfaz con datos sintéticos. |
| Bases protegidas | `odontologia_api_dev`, `odontologia_api_test` y `odontologia_restore_verif`: sin cambios. Sin VPS ni Hostinger. |
| Correcciones | Ninguna de código funcional. |

## S.1 Estado de los hallazgos

| ID | Estado | Evidencia |
|---|---|---|
| N-01 | **Cerrado** | Política centralizada `membership-revocation-policy.ts`, que falla en forma cerrada. Ver S.3. |
| N-02 | **Cerrado** | `INVITABLE_ROLES` y `ASSIGNABLE` incluyen `receptionist`; `max` ya no está fijo en el código. Comprobado por interfaz y por la API de punta a punta. Ver S.3. |
| D-01 | **Cerrado** | La 16 crea el catálogo completo (14 permisos, 26 asignaciones). Una base nueva llega a 16/16 sin scripts ocultos. Ver S.2. |
| D-02 | **Cerrado** | `db:check` y `db:migrate` están versionados. En producción, la API **no arranca** con un esquema incompleto. Ver S.2. |
| D-03 | **Cerrado** | `api/deploy/odonto-lab/` (compose, `.env.example` sin secretos y README). El laboratorio se reconstruyó desde ahí con los secretos externos y los datos persistieron. |

## S.2 Migraciones

**Bases MySQL 8.0.40 efímeras** (contenedor desechable, eliminado al terminar): **15/16 verificaciones OK**. La única diferencia es R-02.

| Escenario | Resultado |
|---|---|
| **Base totalmente nueva**, CLI oficial | Dry-run lista 16 pendientes sin aplicar. `--apply` → 16/16. 14 permisos; matriz 12/7/7/0; `platform_admin` creado; `receptionist` sin permisos clínicos ni administrativos. Repetir `--apply` aplica 0. `--check` devuelve código 0. Si `--database` ≠ `--confirm`, aborta. |
| **Base que ejecutó la versión ANTERIOR de la 16** (código de `5e024e2`) | El CLI nuevo aplica **0** migraciones (16/16 por nombre). El catálogo resultante es **idéntico** al de una base nueva (14 permisos, 26 asignaciones). **No hace falta una migración de reconciliación.** |
| **`odontologia_lab` real** (ejecutó la 16 vieja) | `db:check`: 16/16, 14 permisos, 12/7/7/0. Las 26 asignaciones son **exactamente** las de una base nueva. |
| **Base con catálogo personalizado** antes de la 16 nueva | Conserva el nombre de rol personalizado y un permiso propio con su asignación. **Vuelve a agregar** una asignación estándar que se había quitado a propósito (R-02). |
| **Base incompleta (15/16)** | `--check` devuelve código 1 y nombra la migración faltante. |
| **Imagen real de la API**, `NODE_ENV=production` | Contra 15/16: **sale con código 1** («Esquema desactualizado… Faltan migraciones: ReceptionistRole1800000000016»). Contra 16/16: arranca. La contraseña nunca aparece en el log. |
| **CLI compilado dentro de la imagen** (como indica el README) | Dry-run, `--apply`, `--check` y la protección `--confirm` funcionan sobre una base nueva. |

**Integridad de roles existentes:** el catálogo usa `INSERT … WHERE NOT EXISTS`. Nunca renombra, borra ni modifica roles o permisos existentes, y `staff_future` queda con 0 permisos.

## S.3 Seguridad (laboratorio, cuentas descartables)

**N-01: 29/29.** El informe automático marcaba 8 como «FALLA» por un error de comparación de mi script; los valores obtenidos coinciden con lo esperado.

| Caso de revocación desde Empleados | Resultado |
|---|---|
| Propia cuenta | **403** `EMPLOYEE_REVOKE_SELF_FORBIDDEN` |
| Odontólogo | **403** `EMPLOYEE_REVOKE_PROTECTED_ROLE` |
| Otro administrador de clínica | **403** |
| Recepción + odontólogo | **403** (falla cerrada ante cualquier rol no administrativo) |
| Cuenta con rol de plataforma (+ Recepción) | **403** |
| Solo Recepción · solo Personal administrativo | **200**, membresía revocada |

- En cada 403, la membresía sigue activa y la ficha laboral **no cambia** (rollback de la transacción).
- **Baja laboral independiente:** desactivar a un odontólogo con «mantener acceso» → 200, y sigue entrando al odontograma.
- **Multiclínica:** revocar a una recepcionista en Centro corta su token en Centro (401), pero conserva su acceso y sus pacientes en Sur.
- **La plataforma** sigue pudiendo revocar a un odontólogo.
- **Otros actores:** un administrador de otra clínica recibe 404 o 403; Recepción recibe 403 al intentar desactivar empleados.

**N-02:**

- **Por API, 14/14:**
  1. Invitación solo con `receptionist`.
  2. Correo en Mailpit; el token viaja en el **fragmento** `#token=` (no llega a los registros del servidor).
  3. Aceptación y alta de la cuenta.
  4. Ingreso con exactamente 7 permisos.
  5. 403 en ficha, odontograma, tratamientos, diagnósticos, empleados, miembros y otorgamiento de roles.
- **Por interfaz Laravel:**
  - invitación con solo «Recepción» → «Invitación enviada…» y roles `receptionist` en la base;
  - «+ Recepción» sobre un miembro existente → «Rol agregado…» y rol activo.

**Regresión y aislamiento: 12/12.** El odontólogo ve ficha, odontograma, tratamientos y catálogo, y crea un diagnóstico. Recepción recibe 403 en lo clínico. Entre clínicas: 404/403, y la búsqueda de personas no cruza clínicas.

## S.4 Pruebas

| Suite | Resultado |
|---|---|
| NestJS Jest (completa) | **59 suites OK, 1 omitida; 801 OK, 16 omitidas, 0 fallidas** |
| TypeScript `tsc --noEmit` | OK |
| Laravel `php artisan test` | **236 OK** (2070 aserciones) |
| JavaScript `npm run test:js` | **21/21** |
| Vite `npm run build` | OK |

## S.5 Despliegue

| Verificación | Resultado |
|---|---|
| 15 y 16 registradas y ejecutables en orden | Sí, en base nueva y en base existente (S.2) |
| Bloqueo de arranque con esquema incompleto | Sí, en producción (`strict` por defecto). En desarrollo, `warn`. |
| Secretos fuera de Git | Sí. `.env.example` sin valores; las imágenes no contienen `.env`. |
| Persistencia Docker | Sí. Reconstrucción con el compose versionado: conteos idénticos (usuarios, clínicas, personas, pacientes, empleados, turnos, eventos, asignaciones). |
| Dependencias de `odontologia_api_test` | Ninguna en el código de ejecución |
| Sistema tradicional | Disponible (8100, 9132, 8025 y 3306 responden) |
| NFS, Minecraft, Hostinger | Sin cambios |

## S.6 Riesgos pendientes (no bloquean el push)

| ID | Sev. | Riesgo | Sugerencia |
|---|---|---|---|
| R-01 | Media | La 16 importa `buildSeedPlan()` del seed **vivo**. Si mañana cambia `roles.seed.ts`, una instalación nueva ejecutaría una 16 distinta de la que ejecutaron las existentes, sin que la tabla `migrations` lo refleje. **Hoy no hay divergencia** (26/26 idénticas). | Congelar en la 16 una copia de su catálogo. Hacer cada cambio futuro del catálogo en una migración nueva. |
| R-02 | Baja | En una base que llegue a la 16 con asignaciones estándar **quitadas a propósito**, la 16 las vuelve a agregar. No se conoce ninguna instalación así: `test` tiene la matriz estándar. | Documentarlo o verificar antes de migrar bases antiguas |
| R-03 | Baja | Al intentar revocar una cuenta protegida, la interfaz muestra «Tu rol en esta clínica no permite esta acción.» en lugar del motivo de la API: `TraduceErroresApi.php:17` `MOTIVOS_403` no incluye `EMPLOYEE_REVOKE_*`. La seguridad es correcta; el manual lo explica. | Agregar los dos códigos a `MOTIVOS_403` |
| R-04 | Baja | El formulario de invitación trae «Administrador de clínica» **marcado por defecto** (`Show.vue:47`). Al invitar a recepción hay riesgo de dar permisos de más por olvido. El manual lo advierte. | Sin rol preseleccionado |
| R-05 | Baja | `db:check` **informa** la matriz, pero no la compara contra la esperada. El README pide comprobarla a ojo. | Comparar contra `SEED_CATALOG` y fallar si difiere |
| R-06 | Baja | Los nombres de rol difieren entre instalaciones: una base nueva dice «Odontólogo» y «Personal (reservado)»; el laboratorio, «Odontólogo/a» y «Personal administrativo (futuro)». Plataforma muestra el nombre de la base (`Show.vue:231`). | Unificar en el seed o mostrar etiquetas por código |
| R-07 | Info | `SCHEMA_CHECK_MODE=skip` anula el bloqueo. Fuera de producción el modo es `warn`: el entorno tradicional sobre `odontologia_api_test` (14 migraciones) arrancaría con advertencia y 503 en las rutas nuevas si se reconstruye. | No definir `skip` en producción. Migrar `test` solo con autorización. |
| R-08 | Info | `deploy/odonto-lab/README.md` describe el laboratorio local. Falta la guía específica del VPS (TLS, SMTP real, respaldos cifrados, límites de recursos). | Redactarla antes de desplegar |

Siguen abiertos de revisiones anteriores:
- Menu/MenuRol/GrupoMenu sin tabla;
- `security_events.invitation_id` como FK simple;
- la API local escucha en `0.0.0.0:9132`;
- la × de `staff_future`;
- textos menores de la interfaz.

## S.7 Recomendación

**APROBADO PARA PUSH.** Los cinco hallazgos están cerrados y verificados con evidencia independiente, y las suites están en verde.

**Antes del despliegue privado** en `https://odonto.acbdeveloper.com`:

1. **Recomendado:** R-01 (congelar el catálogo de la 16) y R-04 (sin rol preseleccionado).
2. **Necesario:** la guía del VPS (R-08) y un respaldo verificable previo a `db:migrate`.
