# C4 — Roles y permisos clínicos en un único viaje a MariaDB: equivalencia semántica

Ámbito: `ClinicAccessService.activeMemberships(userId, clinicId?)` (`src/organizacion/clinic-access.service.ts`). Es la fuente única de `ClinicContextGuard` (cada llamada clínica), `GET /auth/memberships` y `/auth/me`.

Motivo: en QA cada viaje a MariaDB cuesta ~213 ms (medido el 2026-12-14). Hoy, con acceso, son 2 viajes secuenciales (roles y luego permisos).

## 1. Antes (2 consultas)

- `ROLES_SQL` → filas `(membership_id, clinic_id, clinic_name, clinic_code, role_code, role_name)`.
  - `FROM clinic_memberships m`
  - `JOIN clinics c ON c.id = m.clinic_id AND c.status = 'active'`
  - `JOIN clinic_membership_roles mr ON mr.clinic_id = m.clinic_id AND mr.membership_id = m.id AND mr.status = 'active'`
  - `JOIN clinic_roles r ON r.id = mr.clinic_role_id`
  - `WHERE m.user_id = ? AND m.status = 'active' [AND m.clinic_id = ?]`
  - `ORDER BY c.name, c.id, r.code`
- `PERMISSIONS_SQL` (**solo si `ROLES_SQL` devolvió filas**) → `DISTINCT (clinic_id, code)`, con los mismos `FROM`/`JOIN m, c, mr` y el mismo `WHERE`, más `JOIN clinic_role_permissions rp ON rp.role_id = mr.clinic_role_id` y `JOIN clinic_permissions p ON p.id = rp.permission_id`, `ORDER BY p.code`.
- Agregación en JS:
  - las entradas por clínica se crean **solo desde filas de roles**, en orden de aparición;
  - los roles se deduplican por `code`;
  - los permisos se agregan **solo** a clínicas ya creadas, deduplicados y en el orden de llegada.

## 2. Después (1 consulta)

`ACCESS_SQL` = rama de roles `UNION ALL` rama de permisos:

| Rama | `kind` | Columnas | FROM / JOIN / WHERE | DISTINCT |
|---|---|---|---|---|
| roles | `'role'` | igual que `ROLES_SQL` + `perm_code = NULL` | **idénticos** a `ROLES_SQL` | no (igual que antes) |
| permisos | `'perm'` | `clinic_id`, `perm_code = p.code`; el resto NULL | **idénticos** a `PERMISSIONS_SQL` | sí, dentro de la rama (igual que antes) |

- **Orden total:** `ORDER BY sort_group, sort_1, sort_2, sort_3`.
  - Roles: `(0, c.name, c.id, r.code)`, igual al `ORDER BY` anterior.
  - Permisos: `(1, NULL, NULL, p.code)`, igual a `ORDER BY p.code`.
  - Todas las filas de roles salen antes que las de permisos, como cuando eran 2 consultas.
- **Parámetros:** `[userId(, clinicId)]` dos veces, uno por rama, en el mismo orden.
- **La agregación JS no cambia:** se separan las filas por `kind` y se aplica el mismo algoritmo.

## 3. Por qué el resultado es idéntico

1. **Mismo predicado de acceso:** cada rama conserva literalmente sus `JOIN` y su `WHERE` (usuario, clínica opcional, `m.status`, `c.status`, `mr.status`, coincidencia `mr.clinic_id = m.clinic_id` y `mr.membership_id = m.id`). Ninguna condición pasa a otra rama ni se relaja.
2. **`UNION ALL`, no `UNION`:** no elimina filas entre ramas. Las filas de roles se conservan con sus repeticiones (el JS las deduplica igual que antes). El `DISTINCT` de permisos sigue aplicándose solo a su rama.
3. **"Permisos solo si hay roles":** antes, sin roles, no se consultaban permisos. Ahora la rama de permisos se evalúa igual, pero:
   - toda fila de permisos exige una fila `m ⋈ c ⋈ mr` activa, la misma base de la rama de roles;
   - la rama de roles agrega `JOIN clinic_roles r ON r.id = mr.clinic_role_id`, y la FK `fk_clinic_membership_roles_clinic_role_id` garantiza que ese rol exista;
   - por lo tanto, si hay permisos para una clínica también hay roles para esa clínica;
   - y aunque no los hubiera, el JS ignora permisos de clínicas sin entrada (igual que antes).
   El resultado sin roles sigue siendo `[]`.
4. **Orden:** las claves de orden reproducen exactamente los dos `ORDER BY` anteriores, y las filas de roles siguen saliendo antes que las de permisos.
5. **Collation:** `UNION` combina `r.code` (varchar 64) con `p.code` (varchar 100) y `c.name` con NULL. Las 6 tablas usan `utf8mb4` / `utf8mb4_unicode_ci` (migraciones 05 y 06), así que no hay mezcla de collations. Los literales `'role'`/`'perm'` tienen coercibilidad menor y no generan conflicto.
6. **Errores:** `ER_NO_SUCH_TABLE` sigue mapeado a `ClinicSchemaMissingError` (mismo `try/catch`).
7. **Lectura en cada petición:** sigue sin caché. Una revocación (membresía, rol o clínica) corta el acceso en la petición siguiente.

## 4. Casos límite cubiertos por pruebas

| Caso | Esperado (antes = después) |
|---|---|
| Usuario sin membresías | `[]` |
| Membresía `suspended` o `revoked` | sin acceso a esa clínica |
| Clínica `suspended` o `disabled` | sin acceso a esa clínica |
| Asignación de rol `revoked` (otra activa) | solo el rol activo y sus permisos |
| Todas las asignaciones `revoked` | sin acceso |
| Varios roles con permisos repetidos | permisos sin duplicados, orden por `code` |
| Rol activo sin permisos | entrada con `permissions: []` |
| Varias clínicas | entradas por `c.name, c.id`; permisos de cada clínica aislados |
| Filtro por clínica (`resolve`) | solo esa clínica; otra clínica → `null` |
| Otro usuario en la misma clínica | sus datos no se mezclan |
| Asignación con `mr.clinic_id` distinto del de la membresía | ignorada (condición de JOIN conservada) |
| Esquema ausente | `ClinicSchemaMissingError` |

- **Pruebas unitarias** (siempre corren): `clinic-access.c4-equivalence.spec.ts` compara el algoritmo anterior, copiado literal como referencia, contra el servicio nuevo sobre los mismos datos. `clinic-context.spec.ts` verifica el contrato SQL.
- **Prueba sobre MySQL/MariaDB real** (`OD_C4_EQUIV=1`, solo hosts locales): crea una base descartable `odonto_c4_equiv_<pid>_<tiempo>`, carga los casos, ejecuta **el SQL anterior literal** y el nuevo, compara y borra la base. No toca otras bases.

## Verificación local del 15/12/2026

MySQL Community 8.0.44, instancia temporal en loopback y cuenta exclusiva limitada al prefijo de la prueba. Pasaron 28 comparaciones y un caso con expectativas expresas. La suite rechaza root y la cuenta de aplicación. CREATE debe completar antes de habilitar la limpieza. El cierre ocurre también si la limpieza falla. Nunca usar credenciales de QA para esta prueba.

C4 mide la consulta de roles y permisos. La navegación dinámica añade una consulta al refrescar contexto. El control de especialidad añade una consulta indexada por solicitud dental. Medir el efecto conjunto antes de proyectar latencia. Falta EXPLAIN en MariaDB de destino.

## 5. Resultado esperado

1 viaje en lugar de 2 por llamada autenticada con acceso: **−~213 ms por llamada en QA** (estimado con el RTT medido). No abre conexiones adicionales del pool: es una única consulta en la misma conexión.
