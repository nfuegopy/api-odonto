# Periodontograma: modelo, reglas y API

Módulo independiente del Odontograma. Migración `1800000000022-Periodontogram.ts`. La autoridad es la migración; este documento la explica.

## Tablas

| Tabla | Una fila por | Clave única |
|---|---|---|
| `periodontogramas` | Evaluación | `(clinic_id, id)` |
| `periodontograma_piezas` | Pieza registrada en una evaluación | `(clinic_id, periodontograma_id, pieza)` |
| `periodontograma_sitios` | Sitio con al menos un dato | `(clinic_id, periodontograma_id, pieza, sitio)` |

- Todas las claves foráneas incluyen `clinic_id` y son `RESTRICT`: la base impide mezclar clínicas.
- Reutiliza `pacientes`, `profesionales`, `consultas`, `clinics` y `usuarios`. No duplica ninguno.
- No lee ni escribe `odontogramas` ni `odontograma_registros`. En código solo comparte dos funciones: la numeración FDI (`isPermanent`) y la ficha profesional propia (`ownProfessional`).

### `periodontogramas`

`paciente_id`, `profesional_id` (responsable), `consulta_id` (opcional), `evaluado_at` (UTC), `estado` (`draft`, `final`, `voided`), `observaciones`, `version`, y quién y cuándo creó, modificó, finalizó o anuló, con `motivo_anulacion`.

### `periodontograma_piezas`

`pieza` FDI permanente (11 a 48), `estado` (`presente`, `ausente`, `implante`), `movilidad` 0 a 3, `furca_v`, `furca_l`, `furca_m`, `furca_d` 0 a 3 y `nota`.

### `periodontograma_sitios`

`sitio`: `MV`, `V`, `DV` (vestibular) y `ML`, `L`, `DL` (lingual, o palatino en la arcada superior). `sondaje` 0 a 20 mm, `recesion` -10 a 20 mm, `sangrado`, `placa` y `supuracion`.

## No registrado y cero

- `NULL` es **no registrado**. `0` es un valor medido, o un hallazgo evaluado y ausente.
- Una pieza o un sitio sin datos **no se guarda**. Si una pieza no figura en la evaluación, no se registró: no se puede afirmar que esté presente.
- Los porcentajes usan como total solo los sitios registrados.
- La API rechaza `""`, `"3"` o `false` en un campo numérico, para que nada termine en 0 por conversión.

## Reglas

| Regla | Comportamiento |
|---|---|
| Nivel de inserción clínica (NIC) | `sondaje + recesión`. Se calcula al leer y no se guarda. Falta si no están ambos datos o si es un implante |
| Recesión negativa | El margen está por encima del límite amelocementario. No puede superar el sondaje |
| Pieza ausente | No admite mediciones |
| Implante | Admite sitios. No admite movilidad ni furcación |
| Furcación | Molares superiores V, M, D. Molares inferiores V, L. Piezas 14 y 24 M, D |
| Autor | Profesional activo vinculado a la cuenta. Solo él guarda, finaliza y anula |
| Alta | Paciente activo y un solo borrador por profesional y paciente |
| Fecha | No puede ser futura (5 minutos de tolerancia) |
| Consulta | Opcional. Debe ser del paciente, propia y no estar anulada |
| Finalizada | No se modifica. Solo se anula, con motivo |
| Borrado | No existe. Guardar un borrador reemplaza su contenido completo |
| Concurrencia | `version`: si cambió, 409 y no se guarda nada |

## Representación gráfica

La web dibuja lo que devuelve la API y no agrega datos. Geometría en `front-odonto/resources/js/Support/periodontogramaGrafico.js`, con pruebas.

- **Escala:** 4 unidades por milímetro desde el límite amelocementario (LAC), de -7 a 15 mm. Lo que excede se recorta y se marca con una flecha; el número conserva el valor.
- **Sondaje:** del margen (`recesion`) al fondo (`recesion + sondaje`).
- **Sondaje sin recesión:** la posición del margen es desconocida. Se dibuja punteado desde el LAC, sin línea de margen. Nunca se supone una recesión de 0.
- **Margen:** une solo sitios contiguos de la misma cara con recesión registrada.
- **No registrado:** un punto en las filas numéricas y nada en las de hallazgos. «No» es un símbolo vacío.
- **Furcación mesial y distal superior:** se muestra por palatino.

## Decisiones que debe validar un odontólogo

No estaban definidas en el pedido. Se eligió la opción más conservadora.

1. **Movilidad 0 a 3 y furcación 0 a 3**, sin nombrar una clasificación (Miller, Hamp, Glickman).
2. **Entradas de furcación** según la anatomía habitual. Las variantes anatómicas van en la nota.
3. **NIC en implantes:** no se informa, porque no hay límite amelocementario.
4. **Sin umbrales ni colores de «normal» o «patológico»** y sin diagnóstico automático. La comparación muestra diferencias, no las interpreta.
5. **Solo dentición permanente.**
6. **No se copian datos** del Odontograma ni de la evaluación anterior, tampoco las piezas ausentes.
7. **La evaluación finalizada no se puede enmendar:** se anula y se crea otra.
8. **Un profesional dado de baja** deja sus borradores sin quien los cierre. Falta definir quién puede hacerlo.
9. **Sondaje sin recesión:** confirmar que conviene dibujarlo punteado desde el LAC en lugar de no dibujarlo.
10. **Implantes:** el gráfico usa la misma línea de referencia que los dientes. Definir si debe ser el hombro del implante u otra.
11. **Siluetas y orden de las caras:** dientes esquemáticos, con vestibular hacia afuera en ambas arcadas.

## Permisos y menú

| Permiso | Necesita | Rol de base |
|---|---|---|
| `clinic.periodontogram.read` | `clinic.patients.read` | `dentist` |
| `clinic.periodontogram.write` | `clinic.periodontogram.read` | `dentist` |

- La migración los otorga a `dentist` **solo si ese rol conserva** `clinic.records.read` y `clinic.records.write`, respectivamente. Ningún otro rol los recibe, tampoco los creados por la plataforma ni `platform_admin`.
- `clinic_navigation` suma `clinica-odontograma` (permiso `clinic.records.read`) y `clinica-periodontograma`, ambos con área `dentistry` y grupo `Odontología`.

## Endpoints

Sesión, `X-Clinic-Id`, permiso y área Odontología obligatorios. Un registro de otra clínica responde 404.

| Método y ruta | Permiso | Cuerpo |
|---|---|---|
| `GET /clinic/patients/:id/periodontograms` | read | |
| `POST /clinic/patients/:id/periodontograms` | write | `evaluado_at?` (ISO con zona), `consulta_id?` |
| `GET /clinic/periodontograms/:id` | read | |
| `PUT /clinic/periodontograms/:id` | write | `version`, `evaluado_at`, `observaciones?`, `piezas[]` |
| `POST /clinic/periodontograms/:id/finalize` | write | `version` |
| `POST /clinic/periodontograms/:id/void` | write | `motivo` |

Errores: `PERIO_NOT_FOUND` 404, `PERIO_NOT_AUTHOR` y `RECORDS_NO_PROFESSIONAL_LINK` 403, `PERIO_DRAFT_EXISTS`, `PERIO_VERSION_CONFLICT`, `PERIO_LOCKED` y `PERIO_VOIDED` 409, `PERIO_RULE`, `PERIO_EMPTY`, `PERIO_DATE_FUTURE`, `PATIENT_INACTIVE` y `CONSULTATION_INVALID` 422.

Auditoría: `periodontogram.viewed`, `created`, `updated`, `finalized` y `voided`, solo con identificadores y cantidades.

## Aplicar y volver atrás

- Aditiva e idempotente. Aplicarla **antes** de arrancar la API nueva: con `SCHEMA_CHECK_MODE=strict` la API no inicia si falta.
- `down` está bloqueado para no perder evaluaciones. Para volver al código anterior no hace falta revertirla.
- Probada en MySQL 8.0.44, sobre una base existente y desde cero. **Falta probarla en MariaDB.**

## Pruebas

- Sin base: `npx jest periodontogram`.
- Con MySQL: `periodontogram.mysql-temp.spec.ts` necesita una instancia aislada ya migrada y con al menos tres usuarios. Variables: `OD_MYSQL_TEMP=1`, `OD_MYSQL_TEMP_SCHEMA=tesaia_test_…`, `DB_HOST=127.0.0.1`, `DB_PORT` distinto de 3306, `DB_USERNAME` distinto de root y `DB_PASSWORD`. Deja datos ficticios en esa base.
