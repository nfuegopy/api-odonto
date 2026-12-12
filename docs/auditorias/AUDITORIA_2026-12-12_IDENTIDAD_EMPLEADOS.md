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
