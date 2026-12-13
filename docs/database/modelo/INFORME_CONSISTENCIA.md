# Informe de consistencia: MySQL, migraciones y entidades

> Generado por `tools/db-docs/generar.cjs` el 2026-12-13. Esquema real: `odontologia_api_test` (MySQL 8.0.40, extraído 2026-12-12T11:29:05.010Z) en una transacción READ ONLY. **Solo documenta: no se corrigió nada.**

## Método

1. **Esquema real:** `INFORMATION_SCHEMA` y `SHOW CREATE TABLE`, sin leer filas de datos.
2. **Migraciones:** se ejecutó el `up()` de las 17 migraciones contra un QueryRunner simulado que solo guarda el SQL (ninguna sentencia llegó a MySQL). El esquema resultante se reprodujo sentencia por sentencia (103 sentencias DDL, 50 DML, 0 sin interpretar) y se comparó con el `SHOW CREATE TABLE` real, ambos con el mismo parser.
3. **Entidades:** se construyeron los metadatos de las 43 entidades con TypeORM (`buildMetadatas`, sin conexión) y se derivó el tipo SQL con el mismo algoritmo que usa `synchronize`.
4. **Registro:** tabla `migrations` ↔ archivos ↔ `baseline.registry.ts` (manifiesto B5).

**Severidad:** *alta* = la estructura difiere o algo puede fallar en ejecución · *media* = riesgo de comportamiento distinto · *baja* = diferencia de declaración sin efecto práctico · *informativa* = esperado o de diseño.

## Resumen

| Comparación | Alta | Media | Baja | Informativa |
|---|---|---|---|---|
| MySQL ↔ migraciones | 4 | 0 | 0 | 38 |
| MySQL ↔ entidades TypeORM | 5 | 0 | 1 | 23 |
| Registro de migraciones | 3 | 1 | 0 | 0 |
| Multitenancy | 0 | 1 | 0 | 0 |
| Revisión manual del código | 1 | 0 | 0 | 0 |

## Entidades sin tabla

- `ClinicProcedure` → tabla `clinic_procedures` (src/clinica/entities/clinic-procedure.entity.ts). Módulos: src/clinica/clinica.module.ts; cargada en runtime: **sí**; servicios: src/clinica/clinic-procedures.service.ts; controladores: src/clinica/clinic-procedures.controller.ts.
- `GrupoMenu` → tabla `grupo_menu` (src/referenciales/parametros/grupo-menu/entities/grupo-menu.entity.ts). Módulos: src/referenciales/parametros/grupo-menu/grupo-menu.module.ts, src/referenciales/parametros/menu/menu.module.ts; cargada en runtime: **sí**; servicios: src/referenciales/parametros/grupo-menu/grupo-menu.service.ts, src/referenciales/parametros/menu/menu.service.ts; controladores: src/referenciales/parametros/grupo-menu/grupo-menu.controller.ts, src/referenciales/parametros/menu/menu.controller.ts.
- `Menu` → tabla `menu` (src/referenciales/parametros/menu/entities/menu.entity.ts). Módulos: src/referenciales/parametros/menu/menu.module.ts, src/referenciales/parametros/menu-rol/menu-rol.module.ts; cargada en runtime: **sí**; servicios: src/referenciales/parametros/menu/menu.service.ts, src/referenciales/parametros/menu-rol/menu-rol.service.ts; controladores: src/referenciales/parametros/menu/menu.controller.ts, src/referenciales/parametros/menu-rol/menu-rol.controller.ts.
- `MenuRol` → tabla `menu_rol` (src/referenciales/parametros/menu-rol/entities/menu-rol.entity.ts). Módulos: src/referenciales/parametros/menu-rol/menu-rol.module.ts, src/referenciales/parametros/roles/roles.module.ts; cargada en runtime: **sí**; servicios: src/referenciales/parametros/menu-rol/menu-rol.service.ts, src/referenciales/parametros/roles/roles.service.ts; controladores: src/referenciales/parametros/menu-rol/menu-rol.controller.ts, src/referenciales/parametros/roles/roles.controller.ts.

## MySQL ↔ migraciones

| Severidad | Tabla | Elemento | Detalle |
|---|---|---|---|
| alta | clinic_employees | columna persona_id | La migración ClinicEmployeesPersona1800000000015 la define pero no existe en MySQL. |
| alta | clinic_employees | índice uq_clinic_employees_clinic_persona | La migración ClinicEmployeesPersona1800000000015 lo define pero no existe en MySQL. |
| alta | clinic_employees | FK fk_clinic_employees_persona | La migración ClinicEmployeesPersona1800000000015 la define pero no existe en MySQL. |
| alta | clinic_procedures | tabla | La migración ClinicProcedures1800000000018 la crea pero no existe en MySQL. |
| informativa | clinic_agenda_settings | índice fk_clinic_agenda_settings_updated_by | Índice creado implícitamente por MySQL para la FK del mismo nombre (no figura en la migración; esperado). |
| informativa | clinic_personas | índice fk_clinic_personas_created_by | Índice creado implícitamente por MySQL para la FK del mismo nombre (no figura en la migración; esperado). |
| informativa | consultas | índice fk_consultas_created_by | Índice creado implícitamente por MySQL para la FK del mismo nombre (no figura en la migración; esperado). |
| informativa | consultas | índice fk_consultas_updated_by | Índice creado implícitamente por MySQL para la FK del mismo nombre (no figura en la migración; esperado). |
| informativa | dental_finding_types | CHECK chk_dental_finding_types_color | MySQL reescribe la expresión; la comparación textual normalizada no coincide. Revisar a mano: migración «`color` REGEXP '^#[0-9A-Fa-f]{6}$'» / MySQL «regexp_like(`color`,_utf8mb4'^#[0-9A-Fa-f]{6}$')». |
| informativa | diagnosticos | índice fk_diagnosticos_profesional | Índice creado implícitamente por MySQL para la FK del mismo nombre (no figura en la migración; esperado). |
| informativa | diagnosticos | índice fk_diagnosticos_consulta | Índice creado implícitamente por MySQL para la FK del mismo nombre (no figura en la migración; esperado). |
| informativa | diagnosticos | índice fk_diagnosticos_registro | Índice creado implícitamente por MySQL para la FK del mismo nombre (no figura en la migración; esperado). |
| informativa | diagnosticos | índice fk_diagnosticos_created_by | Índice creado implícitamente por MySQL para la FK del mismo nombre (no figura en la migración; esperado). |
| informativa | diagnosticos | CHECK chk_diagnosticos_pieza | MySQL reescribe la expresión; la comparación textual normalizada no coincide. Revisar a mano: migración «`pieza` IS NULL OR (`pieza` DIV 10 BETWEEN 1 AND 4 AND `pieza` MOD 10 BETWEEN 1 AND 8) OR (`pieza` DIV 10 BETWEEN 5 AND 8 AND `pieza` MOD 10 BETWEEN 1 AND 5)» / MySQL «((`pieza` is null) or (((`pieza` DIV 10) between 1 and 4) and ((`pieza` % 10) between 1 and 8)) or (((`pieza` DIV 10) between 5 and 8) and ((`pieza` % 10) between 1 and 5)))». |
| informativa | email_verification_tokens | CHECK chk_email_verification_tokens_terminal_exclusive | MySQL reescribe la expresión; la comparación textual normalizada no coincide. Revisar a mano: migración «NOT (`consumed_at` IS NOT NULL AND `revoked_at` IS NOT NULL)» / MySQL «((`consumed_at` is null) or (`revoked_at` is null))». |
| informativa | migrations | tabla | Tabla técnica creada por el runner de TypeORM, no por una migración del proyecto (esperado). |
| informativa | odontograma_registros | índice fk_odontograma_registros_profesional | Índice creado implícitamente por MySQL para la FK del mismo nombre (no figura en la migración; esperado). |
| informativa | odontograma_registros | índice fk_odontograma_registros_consulta | Índice creado implícitamente por MySQL para la FK del mismo nombre (no figura en la migración; esperado). |
| informativa | odontograma_registros | índice fk_odontograma_registros_superseded | Índice creado implícitamente por MySQL para la FK del mismo nombre (no figura en la migración; esperado). |
| informativa | odontograma_registros | índice fk_odontograma_registros_created_by | Índice creado implícitamente por MySQL para la FK del mismo nombre (no figura en la migración; esperado). |
| informativa | odontograma_registros | índice fk_odontograma_registros_cerrado_by | Índice creado implícitamente por MySQL para la FK del mismo nombre (no figura en la migración; esperado). |
| informativa | odontograma_registros | CHECK chk_odontograma_registros_pieza | MySQL reescribe la expresión; la comparación textual normalizada no coincide. Revisar a mano: migración «(`pieza` DIV 10 BETWEEN 1 AND 4 AND `pieza` MOD 10 BETWEEN 1 AND 8) OR (`pieza` DIV 10 BETWEEN 5 AND 8 AND `pieza` MOD 10 BETWEEN 1 AND 5)» / MySQL «((((`pieza` DIV 10) between 1 and 4) and ((`pieza` % 10) between 1 and 8)) or (((`pieza` DIV 10) between 5 and 8) and ((`pieza` % 10) between 1 and 5)))». |
| informativa | odontogramas | índice fk_odontogramas_updated_by | Índice creado implícitamente por MySQL para la FK del mismo nombre (no figura en la migración; esperado). |
| informativa | paciente_antecedentes | índice fk_paciente_antecedentes_updated_by | Índice creado implícitamente por MySQL para la FK del mismo nombre (no figura en la migración; esperado). |
| informativa | pacientes | índice fk_pacientes_created_by | Índice creado implícitamente por MySQL para la FK del mismo nombre (no figura en la migración; esperado). |
| informativa | plan_items | índice fk_plan_items_diagnostico | Índice creado implícitamente por MySQL para la FK del mismo nombre (no figura en la migración; esperado). |
| informativa | plan_items | índice fk_plan_items_turno | Índice creado implícitamente por MySQL para la FK del mismo nombre (no figura en la migración; esperado). |
| informativa | plan_items | índice fk_plan_items_consulta | Índice creado implícitamente por MySQL para la FK del mismo nombre (no figura en la migración; esperado). |
| informativa | plan_items | índice fk_plan_items_profesional | Índice creado implícitamente por MySQL para la FK del mismo nombre (no figura en la migración; esperado). |
| informativa | plan_items | índice fk_plan_items_registro | Índice creado implícitamente por MySQL para la FK del mismo nombre (no figura en la migración; esperado). |
| informativa | plan_items | índice fk_plan_items_created_by | Índice creado implícitamente por MySQL para la FK del mismo nombre (no figura en la migración; esperado). |
| informativa | plan_items | índice fk_plan_items_updated_by | Índice creado implícitamente por MySQL para la FK del mismo nombre (no figura en la migración; esperado). |
| informativa | plan_items | CHECK chk_plan_items_pieza | MySQL reescribe la expresión; la comparación textual normalizada no coincide. Revisar a mano: migración «`pieza` IS NULL OR (`pieza` DIV 10 BETWEEN 1 AND 4 AND `pieza` MOD 10 BETWEEN 1 AND 8) OR (`pieza` DIV 10 BETWEEN 5 AND 8 AND `pieza` MOD 10 BETWEEN 1 AND 5)» / MySQL «((`pieza` is null) or (((`pieza` DIV 10) between 1 and 4) and ((`pieza` % 10) between 1 and 8)) or (((`pieza` DIV 10) between 5 and 8) and ((`pieza` % 10) between 1 and 5)))». |
| informativa | plan_versiones | índice fk_plan_versiones_created_by | Índice creado implícitamente por MySQL para la FK del mismo nombre (no figura en la migración; esperado). |
| informativa | planes_tratamiento | índice fk_planes_tratamiento_profesional | Índice creado implícitamente por MySQL para la FK del mismo nombre (no figura en la migración; esperado). |
| informativa | planes_tratamiento | índice fk_planes_tratamiento_created_by | Índice creado implícitamente por MySQL para la FK del mismo nombre (no figura en la migración; esperado). |
| informativa | planes_tratamiento | índice fk_planes_tratamiento_updated_by | Índice creado implícitamente por MySQL para la FK del mismo nombre (no figura en la migración; esperado). |
| informativa | procedure_catalog | índice fk_procedure_catalog_result_finding | Índice creado implícitamente por MySQL para la FK del mismo nombre (no figura en la migración; esperado). |
| informativa | profesional_horarios | índice fk_profesional_horarios_created_by | Índice creado implícitamente por MySQL para la FK del mismo nombre (no figura en la migración; esperado). |
| informativa | profesionales | índice fk_profesionales_created_by | Índice creado implícitamente por MySQL para la FK del mismo nombre (no figura en la migración; esperado). |
| informativa | turnos | índice fk_turnos_created_by | Índice creado implícitamente por MySQL para la FK del mismo nombre (no figura en la migración; esperado). |
| informativa | turnos | índice fk_turnos_updated_by | Índice creado implícitamente por MySQL para la FK del mismo nombre (no figura en la migración; esperado). |

## MySQL ↔ entidades TypeORM

| Severidad | Tabla | Elemento | Detalle |
|---|---|---|---|
| alta | clinic_employees | columna persona_id | La entidad ClinicEmployee.persona_id la mapea pero no existe en MySQL. |
| alta | clinic_procedures | tabla | La entidad ClinicProcedure (src/clinica/entities/clinic-procedure.entity.ts) apunta a una tabla que no existe en MySQL ni en las migraciones. La registra src/clinica/clinica.module.ts, que AppModule carga: cualquier consulta de sus servicios (src/clinica/clinic-procedures.service.ts) fallará con ER_NO_SUCH_TABLE. |
| alta | grupo_menu | tabla | La entidad GrupoMenu (src/referenciales/parametros/grupo-menu/entities/grupo-menu.entity.ts) apunta a una tabla que no existe en MySQL ni en las migraciones. La registra src/referenciales/parametros/grupo-menu/grupo-menu.module.ts, src/referenciales/parametros/menu/menu.module.ts, que AppModule carga: cualquier consulta de sus servicios (src/referenciales/parametros/grupo-menu/grupo-menu.service.ts, src/referenciales/parametros/menu/menu.service.ts) fallará con ER_NO_SUCH_TABLE. |
| alta | menu | tabla | La entidad Menu (src/referenciales/parametros/menu/entities/menu.entity.ts) apunta a una tabla que no existe en MySQL ni en las migraciones. La registra src/referenciales/parametros/menu/menu.module.ts, src/referenciales/parametros/menu-rol/menu-rol.module.ts, que AppModule carga: cualquier consulta de sus servicios (src/referenciales/parametros/menu/menu.service.ts, src/referenciales/parametros/menu-rol/menu-rol.service.ts) fallará con ER_NO_SUCH_TABLE. |
| alta | menu_rol | tabla | La entidad MenuRol (src/referenciales/parametros/menu-rol/entities/menu-rol.entity.ts) apunta a una tabla que no existe en MySQL ni en las migraciones. La registra src/referenciales/parametros/menu-rol/menu-rol.module.ts, src/referenciales/parametros/roles/roles.module.ts, que AppModule carga: cualquier consulta de sus servicios (src/referenciales/parametros/menu-rol/menu-rol.service.ts, src/referenciales/parametros/roles/roles.service.ts) fallará con ER_NO_SUCH_TABLE. |
| baja | clinic_employees | índice uq_clinic_employees_clinic_persona | La entidad declara UNIQUE (clinic_id, persona_id) y MySQL no tiene un índice equivalente. |
| informativa | ciudades | índices | 1 índice(s) de MySQL no declarados en Ciudad: idx_ciudades_departamento_id. |
| informativa | clinic_agenda_settings | relaciones | 2 de 2 FK de MySQL no tienen relación TypeORM en ClinicAgendaSettings (se usan columnas *_id planas; la integridad la da la base): fk_clinic_agenda_settings_clinic_id, fk_clinic_agenda_settings_updated_by. |
| informativa | clinic_personas | relaciones | 2 de 2 FK de MySQL no tienen relación TypeORM en ClinicPersona (se usan columnas *_id planas; la integridad la da la base): fk_clinic_personas_clinic_id, fk_clinic_personas_created_by. |
| informativa | consultas | relaciones | 6 de 6 FK de MySQL no tienen relación TypeORM en Consulta (se usan columnas *_id planas; la integridad la da la base): fk_consultas_clinic_id, fk_consultas_created_by, fk_consultas_paciente, fk_consultas_profesional, fk_consultas_turno, fk_consultas_updated_by. |
| informativa | departamentos | índices | 1 índice(s) de MySQL no declarados en Departamento: idx_departamentos_pais_id. |
| informativa | diagnosticos | relaciones | 6 de 6 FK de MySQL no tienen relación TypeORM en Diagnostico (se usan columnas *_id planas; la integridad la da la base): fk_diagnosticos_clinic_id, fk_diagnosticos_consulta, fk_diagnosticos_created_by, fk_diagnosticos_paciente, fk_diagnosticos_profesional, fk_diagnosticos_registro. |
| informativa | migrations | tabla | Tabla técnica de TypeORM sin entidad (esperado). |
| informativa | odontograma_registros | relaciones | 8 de 8 FK de MySQL no tienen relación TypeORM en OdontogramaRegistro (se usan columnas *_id planas; la integridad la da la base): fk_odontograma_registros_cerrado_by, fk_odontograma_registros_clinic_id, fk_odontograma_registros_consulta, fk_odontograma_registros_created_by, fk_odontograma_registros_finding, fk_odontograma_registros_paciente, fk_odontograma_registros_profesional, fk_odontograma_registros_superseded. |
| informativa | odontogramas | relaciones | 3 de 3 FK de MySQL no tienen relación TypeORM en Odontograma (se usan columnas *_id planas; la integridad la da la base): fk_odontogramas_clinic_id, fk_odontogramas_paciente, fk_odontogramas_updated_by. |
| informativa | paciente_antecedentes | relaciones | 3 de 3 FK de MySQL no tienen relación TypeORM en PacienteAntecedentes (se usan columnas *_id planas; la integridad la da la base): fk_paciente_antecedentes_clinic_id, fk_paciente_antecedentes_paciente, fk_paciente_antecedentes_updated_by. |
| informativa | pacientes | relaciones | 4 de 4 FK de MySQL no tienen relación TypeORM en Paciente (se usan columnas *_id planas; la integridad la da la base): fk_pacientes_clinic_id, fk_pacientes_created_by, fk_pacientes_persona, fk_pacientes_responsable. |
| informativa | password_reset_tokens | índices | 1 índice(s) de MySQL no declarados en PasswordResetToken: idx_password_reset_tokens_usuario_id. |
| informativa | persona_documentos | índices | 2 índice(s) de MySQL no declarados en PersonaDocumento: idx_persona_documentos_persona_id, idx_persona_documentos_tipo_documento_id. |
| informativa | personas | índices | 1 índice(s) de MySQL no declarados en Persona: idx_personas_ciudad_id. |
| informativa | plan_items | relaciones | 10 de 10 FK de MySQL no tienen relación TypeORM en PlanItem (se usan columnas *_id planas; la integridad la da la base): fk_plan_items_clinic_id, fk_plan_items_consulta, fk_plan_items_created_by, fk_plan_items_diagnostico, fk_plan_items_plan, fk_plan_items_procedure, fk_plan_items_profesional, fk_plan_items_registro, fk_plan_items_turno, fk_plan_items_updated_by. |
| informativa | plan_versiones | relaciones | 3 de 3 FK de MySQL no tienen relación TypeORM en PlanVersion (se usan columnas *_id planas; la integridad la da la base): fk_plan_versiones_clinic_id, fk_plan_versiones_created_by, fk_plan_versiones_plan. |
| informativa | planes_tratamiento | relaciones | 5 de 5 FK de MySQL no tienen relación TypeORM en PlanTratamiento (se usan columnas *_id planas; la integridad la da la base): fk_planes_tratamiento_clinic_id, fk_planes_tratamiento_created_by, fk_planes_tratamiento_paciente, fk_planes_tratamiento_profesional, fk_planes_tratamiento_updated_by. |
| informativa | procedure_catalog | relaciones | 1 de 1 FK de MySQL no tienen relación TypeORM en ProcedureCatalog (se usan columnas *_id planas; la integridad la da la base): fk_procedure_catalog_result_finding. |
| informativa | profesional_horarios | relaciones | 3 de 3 FK de MySQL no tienen relación TypeORM en ProfesionalHorario (se usan columnas *_id planas; la integridad la da la base): fk_profesional_horarios_clinic_id, fk_profesional_horarios_created_by, fk_profesional_horarios_profesional. |
| informativa | profesionales | relaciones | 4 de 4 FK de MySQL no tienen relación TypeORM en Profesional (se usan columnas *_id planas; la integridad la da la base): fk_profesionales_clinic_id, fk_profesionales_created_by, fk_profesionales_membership, fk_profesionales_persona. |
| informativa | refresh_tokens | índices | 1 índice(s) de MySQL no declarados en RefreshToken: idx_refresh_tokens_usuario_id. |
| informativa | turnos | relaciones | 5 de 5 FK de MySQL no tienen relación TypeORM en Turno (se usan columnas *_id planas; la integridad la da la base): fk_turnos_clinic_id, fk_turnos_created_by, fk_turnos_paciente, fk_turnos_profesional, fk_turnos_updated_by. |
| informativa | usuarios | índices | 2 índice(s) de MySQL no declarados en Usuario: idx_usuarios_persona_id, idx_usuarios_rol_id. |

## Registro de migraciones

| Severidad | Tabla | Elemento | Detalle |
|---|---|---|---|
| alta | (migrations) | ClinicEmployeesPersona1800000000015 | El archivo src/database/migrations/1800000000015-ClinicEmployeesPersona.ts no figura como aplicado en MySQL. |
| alta | (migrations) | ReceptionistRole1800000000016 | El archivo src/database/migrations/1800000000016-ReceptionistRole.ts no figura como aplicado en MySQL. |
| alta | (migrations) | ClinicProcedures1800000000018 | El archivo src/database/migrations/1800000000018-ClinicProcedures.ts no figura como aplicado en MySQL. |
| media | (baseline.registry.ts) | ClinicProcedures1800000000018 | src/database/migrations/1800000000018-ClinicProcedures.ts no está en el manifiesto B5. |

## Multitenancy

| Severidad | Tabla | Elemento | Detalle |
|---|---|---|---|
| media | security_events | FK fk_security_events_invitation_id | FK simple entre tablas por clínica: la base NO garantiza la misma clínica (→ clinic_invitations). |

## Revisión manual del código

| Severidad | Tabla | Elemento | Detalle |
|---|---|---|---|
| alta | menu_rol | revisión manual | Revisado a mano: MenuRolGuard (src/common/guards/menu-rol.guard.ts) consulta menu_rol mediante DataSource y protege los controladores heredados personas, persona-documentos y usuarios (Admin). Si el usuario no tiene rol heredado (usuarios.rol_id NULL, permitido desde la migración 02) responde 403 antes de consultar; si tiene rol_id, la consulta a una tabla inexistente produce un error 500 (ER_NO_SUCH_TABLE). No afecta a los módulos clínicos ni de organización, que usan permisos por clínica. No se corrigió: requiere decisión del propietario (crear las tablas heredadas o retirar esos módulos/guard). (2026-12-12) |

## Limitaciones

- La comparación de CHECK es textual tras normalizar; MySQL reescribe las expresiones, así que una diferencia *informativa* requiere revisión a mano, no implica un error.
- El parser cubre la gramática DDL que usan las migraciones actuales (CREATE/ALTER/DROP/RENAME TABLE, CREATE INDEX). Una sentencia no reconocida se reporta arriba como "sin interpretar" y el generador falla en vez de omitirla.
- Los vínculos con servicios se detectan por uso del nombre de la clase de la entidad (sin comentarios); un acceso por SQL crudo a la tabla no aparece.
- Solo se inspeccionó `odontologia_api_test`. `odontologia_api_dev` no se tocó.
