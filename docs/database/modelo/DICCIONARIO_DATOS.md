# Diccionario de datos

> Generado por `tools/db-docs/generar.cjs` desde el esquema real de `odontologia_api_test` (MySQL 8.0.40, extraído 2026-12-12T11:29:05.010Z), contrastado con las migraciones y las entidades TypeORM. No editar a mano: la función de cada tabla se mantiene en `tools/db-docs/dominios.json`.

## Resumen

| Elemento | Cantidad |
|---|---|
| Tablas | 40 |
| Columnas | 366 |
| Relaciones (FK) | 96 (32 compuestas, 8 1:1) |
| Índices (incluye PRIMARY) | 166 |
| Restricciones CHECK | 82 |
| Entidades TypeORM | 43 |
| Migraciones (archivos / aplicadas) | 17 / 14 |

## Multitenancy

- **Raíz del tenant:** `clinics`.
- **Por clínica (19):** tienen `clinic_id NOT NULL` con FK a `clinics`. Toda consulta del servicio filtra por la clínica del contexto; un recurso de otra clínica responde 404.
- **Clínica opcional (1):** `clinic_id` nullable (eventos de plataforma sin clínica).
- **Compartidas (19):** sin `clinic_id`: identidad global (una cuenta sirve a varias clínicas), catálogos globales y tablas técnicas.
- **Aislamiento en la base:** 32 FK son compuestas `(clinic_id, x) → (clinic_id, id)`: MySQL impide que una fila apunte a otra de una clínica distinta. Las tablas destino tienen `UNIQUE(clinic_id, id)` para eso. FK simples entre tablas por clínica: **1**.

| Tabla | Dominio | Clasificación | Multitenancy | FK compuestas misma clínica |
|---|---|---|---|---|
| [ciudades](#ciudades) | Referenciales | catálogo global | Compartida | 0 |
| [clinic_agenda_settings](#clinic_agenda_settings) | Agenda | por clínica | Por clínica | 0 |
| [clinic_employees](#clinic_employees) | Organización y multitenancy | por clínica | Por clínica | 1 |
| [clinic_invitation_roles](#clinic_invitation_roles) | Organización y multitenancy | por clínica | Por clínica | 1 |
| [clinic_invitations](#clinic_invitations) | Organización y multitenancy | por clínica | Por clínica | 0 |
| [clinic_membership_roles](#clinic_membership_roles) | Organización y multitenancy | por clínica | Por clínica | 1 |
| [clinic_memberships](#clinic_memberships) | Organización y multitenancy | por clínica | Por clínica | 0 |
| [clinic_permissions](#clinic_permissions) | Organización y multitenancy | catálogo global | Compartida | 0 |
| [clinic_personas](#clinic_personas) | Pacientes y profesionales | por clínica | Por clínica | 0 |
| [clinic_role_permissions](#clinic_role_permissions) | Organización y multitenancy | catálogo global | Compartida | 0 |
| [clinic_roles](#clinic_roles) | Organización y multitenancy | catálogo global | Compartida | 0 |
| [clinics](#clinics) | Organización y multitenancy | raíz del tenant | Raíz del tenant | 0 |
| [consultas](#consultas) | Ficha clínica | por clínica | Por clínica | 3 |
| [dental_finding_types](#dental_finding_types) | Odontograma | catálogo global | Compartida | 0 |
| [departamentos](#departamentos) | Referenciales | catálogo global | Compartida | 0 |
| [diagnosticos](#diagnosticos) | Diagnósticos, planes y presupuestos | por clínica | Por clínica | 4 |
| [email_verification_tokens](#email_verification_tokens) | Identidad y autenticación | identidad global | Compartida | 0 |
| [migrations](#migrations) | Infraestructura | infraestructura | Compartida | 0 |
| [odontograma_registros](#odontograma_registros) | Odontograma | por clínica | Por clínica | 4 |
| [odontogramas](#odontogramas) | Odontograma | por clínica | Por clínica | 1 |
| [paciente_antecedentes](#paciente_antecedentes) | Ficha clínica | por clínica | Por clínica | 1 |
| [pacientes](#pacientes) | Pacientes y profesionales | por clínica | Por clínica | 2 |
| [paises](#paises) | Referenciales | catálogo global | Compartida | 0 |
| [password_reset_tokens](#password_reset_tokens) | Identidad y autenticación | identidad global | Compartida | 0 |
| [persona_documentos](#persona_documentos) | Identidad y autenticación | identidad global | Compartida | 0 |
| [personas](#personas) | Identidad y autenticación | identidad global | Compartida | 0 |
| [plan_items](#plan_items) | Diagnósticos, planes y presupuestos | por clínica | Por clínica | 6 |
| [plan_versiones](#plan_versiones) | Diagnósticos, planes y presupuestos | por clínica | Por clínica | 1 |
| [planes_tratamiento](#planes_tratamiento) | Diagnósticos, planes y presupuestos | por clínica | Por clínica | 2 |
| [platform_roles](#platform_roles) | Identidad y autenticación | catálogo global | Compartida | 0 |
| [procedure_catalog](#procedure_catalog) | Diagnósticos, planes y presupuestos | catálogo global | Compartida | 0 |
| [profesional_horarios](#profesional_horarios) | Agenda | por clínica | Por clínica | 1 |
| [profesionales](#profesionales) | Pacientes y profesionales | por clínica | Por clínica | 2 |
| [refresh_tokens](#refresh_tokens) | Identidad y autenticación | identidad global | Compartida | 0 |
| [roles](#roles) | Identidad y autenticación | catálogo global | Compartida | 0 |
| [security_events](#security_events) | Identidad y autenticación | auditoría | Clínica opcional | 0 |
| [tipos_documento](#tipos_documento) | Referenciales | catálogo global | Compartida | 0 |
| [turnos](#turnos) | Agenda | por clínica | Por clínica | 2 |
| [user_platform_roles](#user_platform_roles) | Identidad y autenticación | identidad global | Compartida | 0 |
| [usuarios](#usuarios) | Identidad y autenticación | identidad global | Compartida | 0 |

## Identidad y autenticación

Cuentas de usuario globales, persona heredada de la cuenta, tokens de sesión, recuperación y verificación de correo, roles de plataforma y auditoría de seguridad.

Módulos responsables: `src/auth`, `src/identidad`, `src/gestion`. Diagrama: [der/identidad.mmd](der/identidad.mmd).

### email_verification_tokens

Tokens de verificación de correo para cuentas pendientes; solo hash.

- **Multitenancy:** Compartida · **Clasificación:** identidad global · **Engine/collation:** InnoDB / utf8mb4_unicode_ci
- **Clave primaria:** (id)
- **Entidad:** `EmailVerificationToken` (src/identidad/entities/email-verification-token.entity.ts) · **Migración:** `EmailVerification1800000000003`
- **Módulo Nest:** `src/auth/auth.module.ts` · **Servicios:** `src/identidad/email-verification.service.ts`
- **DDL:** [ddl/email_verification_tokens.ddl](ddl/email_verification_tokens.ddl)

| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |
|---|---|---|---|---|---|---|
| `id` | int unsigned | no |  | auto_increment | PK |  |
| `user_id` | int unsigned | no |  |  | FK UK | `usuarios.id` |
| `purpose` | varchar(32) | no | email_verification |  | UK |  |
| `email_normalized` | varchar(255) | no |  |  |  |  |
| `email_version` | int unsigned | no |  |  |  |  |
| `token_hash` | binary(32) | no |  |  | UK |  |
| `active_slot` | tinyint unsigned | sí | 1 |  | UK |  |
| `created_at` | datetime(6) | no |  |  |  |  |
| `expires_at` | datetime(6) | no |  |  |  |  |
| `consumed_at` | datetime(6) | sí |  |  |  |  |
| `revoked_at` | datetime(6) | sí |  |  |  |  |

**Referencia a:**

- `fk_email_verification_tokens_user_id`: (user_id) → [usuarios](#usuarios)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Entre tablas compartidas

**Índices:**

- `uq_email_verification_tokens_token_hash` UNIQUE (token_hash)
- `uq_email_verification_tokens_user_purpose_slot` UNIQUE (user_id, purpose, active_slot)

**CHECK:**

- `chk_email_verification_tokens_active_slot`: `(((consumed_at is null) and (revoked_at is null) and (active_slot is not null) and (active_slot = 1)) or (((consumed_at is not null) or (revoked_at is not null)) and (active_slot is null)))`
- `chk_email_verification_tokens_email_normalized`: `((char_length(email_normalized) > 0) and (email_normalized = lower(trim(email_normalized))))`
- `chk_email_verification_tokens_email_version`: `(email_version >= 1)`
- `chk_email_verification_tokens_expiry`: `(expires_at > created_at)`
- `chk_email_verification_tokens_purpose`: `(purpose = _utf8mb4\'email_verification\')`
- `chk_email_verification_tokens_terminal_exclusive`: `((consumed_at is null) or (revoked_at is null))`

### password_reset_tokens

Tokens de recuperación de contraseña; solo hash, con vencimiento y uso único.

- **Multitenancy:** Compartida · **Clasificación:** identidad global · **Engine/collation:** InnoDB / utf8mb4_unicode_ci
- **Clave primaria:** (id)
- **Entidad:** `PasswordResetToken` (src/auth/entities/password-reset-token.entity.ts) · **Migración:** `IdentityLegacyBaseline1800000000001` (modificada por `HashedAuthTokens1800000000008`)
- **Módulo Nest:** `src/auth/auth.module.ts` · **Servicios:** `src/auth/auth.service.ts`, `src/auth/token-cleanup.service.ts`, `src/gestion/usuarios/usuarios.service.ts`
- **DDL:** [ddl/password_reset_tokens.ddl](ddl/password_reset_tokens.ddl)

| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |
|---|---|---|---|---|---|---|
| `id` | int unsigned | no |  | auto_increment | PK |  |
| `usuario_id` | int unsigned | no |  |  | FK | `usuarios.id` |
| `token_hash` | binary(32) | no |  |  | UK |  |
| `expira_en` | timestamp | no |  |  |  |  |
| `usado` | tinyint | no | 0 |  |  |  |
| `created_at` | timestamp(6) | no | CURRENT_TIMESTAMP(6) |  |  |  |

**Referencia a:**

- `fk_password_reset_tokens_usuario_id`: (usuario_id) → [usuarios](#usuarios)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Entre tablas compartidas

**Índices:**

- `idx_password_reset_tokens_usuario_id` (usuario_id)
- `uq_password_reset_tokens_token_hash` UNIQUE (token_hash)

**CHECK:**

- `chk_password_reset_tokens_expira_after_created`: `(expira_en > created_at)`
- `chk_password_reset_tokens_usado_bool`: `(usado in (0,1))`

### persona_documentos

Documentos de identidad de la persona heredada (número y tipo).

- **Multitenancy:** Compartida · **Clasificación:** identidad global · **Engine/collation:** InnoDB / utf8mb4_unicode_ci
- **Clave primaria:** (id)
- **Entidad:** `PersonaDocumento` (src/gestion/persona-documentos/entities/persona-documento.entity.ts) · **Migración:** `IdentityLegacyBaseline1800000000001`
- **Módulo Nest:** `src/gestion/personas/personas.module.ts`, `src/gestion/usuarios/usuarios.module.ts` · **Servicios:** `src/gestion/personas/personas.service.ts`, `src/gestion/usuarios/usuarios.service.ts`
- **DDL:** [ddl/persona_documentos.ddl](ddl/persona_documentos.ddl)

| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |
|---|---|---|---|---|---|---|
| `id` | int unsigned | no |  | auto_increment | PK |  |
| `numero` | varchar(50) | no |  |  |  |  |
| `fecha_vencimiento` | date | sí |  |  |  |  |
| `persona_id` | int unsigned | no |  |  | FK | `personas.id` |
| `tipo_documento_id` | int unsigned | no |  |  | FK | `tipos_documento.id` |

**Referencia a:**

- `fk_persona_documentos_persona_id`: (persona_id) → [personas](#personas)(id) · 1:N, obligatoria · ON DELETE CASCADE · Entre tablas compartidas
- `fk_persona_documentos_tipo_documento_id`: (tipo_documento_id) → [tipos_documento](#tipos_documento)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Entre tablas compartidas

**Índices:**

- `idx_persona_documentos_persona_id` (persona_id)
- `idx_persona_documentos_tipo_documento_id` (tipo_documento_id)

### personas

Persona heredada asociada a la cuenta de usuario (nombre, apellido, ciudad). Global y fuera del modelo clínico: los pacientes y profesionales usan clinic_personas.

- **Multitenancy:** Compartida · **Clasificación:** identidad global · **Engine/collation:** InnoDB / utf8mb4_unicode_ci
- **Clave primaria:** (id)
- **Entidad:** `Persona` (src/gestion/personas/entities/persona.entity.ts) · **Migración:** `IdentityLegacyBaseline1800000000001`
- **Módulo Nest:** `src/gestion/personas/personas.module.ts`, `src/organizacion/organizacion.module.ts` · **Servicios:** `src/clinica/personas.service.ts`, `src/gestion/personas/personas.service.ts`, `src/identidad/email-verification.service.ts`, `src/organizacion/clinic-invitations.service.ts`, `src/organizacion/clinic-members.service.ts`
- **DDL:** [ddl/personas.ddl](ddl/personas.ddl)

| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |
|---|---|---|---|---|---|---|
| `id` | int unsigned | no |  | auto_increment | PK |  |
| `nombre` | varchar(100) | no |  |  |  |  |
| `apellido` | varchar(100) | no |  |  |  |  |
| `telefono` | varchar(20) | sí |  |  |  |  |
| `direccion` | varchar(255) | sí |  |  |  |  |
| `ciudad_id` | int unsigned | sí |  |  | FK | `ciudades.id` |

**Referencia a:**

- `fk_personas_ciudad_id`: (ciudad_id) → [ciudades](#ciudades)(id) · 1:N, opcional · ON DELETE SET NULL · Entre tablas compartidas

**Referenciada por:**

- [persona_documentos](#persona_documentos).(persona_id) — `fk_persona_documentos_persona_id` (1:N)
- [usuarios](#usuarios).(persona_id) — `FK_899199fd151861c079720cc508f` (1:N)

**Índices:**

- `idx_personas_ciudad_id` (ciudad_id)

### platform_roles

Catálogo de roles de plataforma (p. ej. platform_admin). Separado de los roles clínicos.

- **Multitenancy:** Compartida · **Clasificación:** catálogo global · **Engine/collation:** InnoDB / utf8mb4_unicode_ci
- **Clave primaria:** (id)
- **Entidad:** `PlatformRole` (src/identidad/entities/platform-role.entity.ts) · **Migración:** `PlatformRoles1800000000004`
- **Módulo Nest:** `src/auth/auth.module.ts`, `src/organizacion/organizacion.module.ts` · **Servicios:** —
- **DDL:** [ddl/platform_roles.ddl](ddl/platform_roles.ddl)

| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |
|---|---|---|---|---|---|---|
| `id` | int unsigned | no |  | auto_increment | PK |  |
| `code` | varchar(64) | no |  |  | UK |  |
| `name` | varchar(100) | no |  |  |  |  |
| `description` | text | sí |  |  |  |  |
| `created_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) |  |  |  |
| `updated_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) | on update CURRENT_TIMESTAMP(6) |  |  |

**Referenciada por:**

- [user_platform_roles](#user_platform_roles).(role_id) — `fk_user_platform_roles_role_id` (1:N)

**Índices:**

- `uq_platform_roles_code` UNIQUE (code)

### refresh_tokens

Tokens de renovación de sesión; se guarda solo el hash SHA-256 (migración 08).

- **Multitenancy:** Compartida · **Clasificación:** identidad global · **Engine/collation:** InnoDB / utf8mb4_unicode_ci
- **Clave primaria:** (id)
- **Entidad:** `RefreshToken` (src/auth/entities/refresh-token.entity.ts) · **Migración:** `IdentityLegacyBaseline1800000000001` (modificada por `HashedAuthTokens1800000000008`)
- **Módulo Nest:** `src/auth/auth.module.ts` · **Servicios:** `src/auth/auth.service.ts`, `src/auth/token-cleanup.service.ts`, `src/gestion/usuarios/usuarios.service.ts`
- **DDL:** [ddl/refresh_tokens.ddl](ddl/refresh_tokens.ddl)

| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |
|---|---|---|---|---|---|---|
| `id` | int unsigned | no |  | auto_increment | PK |  |
| `usuario_id` | int unsigned | no |  |  | FK | `usuarios.id` |
| `token_hash` | binary(32) | no |  |  | UK |  |
| `expira_en` | timestamp | no |  |  |  |  |
| `revocado` | tinyint | no | 0 |  |  |  |
| `created_at` | timestamp(6) | no | CURRENT_TIMESTAMP(6) |  |  |  |

**Referencia a:**

- `fk_refresh_tokens_usuario_id`: (usuario_id) → [usuarios](#usuarios)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Entre tablas compartidas

**Índices:**

- `idx_refresh_tokens_usuario_id` (usuario_id)
- `uq_refresh_tokens_token_hash` UNIQUE (token_hash)

**CHECK:**

- `chk_refresh_tokens_expira_after_created`: `(expira_en > created_at)`
- `chk_refresh_tokens_revocado_bool`: `(revocado in (0,1))`

### roles

Roles heredados de la cuenta (usuarios.rol_id, hoy opcional). No intervienen en la autorización clínica.

- **Multitenancy:** Compartida · **Clasificación:** catálogo global · **Engine/collation:** InnoDB / utf8mb4_unicode_ci
- **Clave primaria:** (id)
- **Entidad:** `Role` (src/referenciales/parametros/roles/entities/role.entity.ts) · **Migración:** `IdentityLegacyBaseline1800000000001`
- **Módulo Nest:** `src/referenciales/parametros/menu-rol/menu-rol.module.ts`, `src/referenciales/parametros/roles/roles.module.ts` · **Servicios:** `src/referenciales/parametros/menu-rol/menu-rol.service.ts`, `src/referenciales/parametros/roles/roles.service.ts`
- **DDL:** [ddl/roles.ddl](ddl/roles.ddl)

| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |
|---|---|---|---|---|---|---|
| `id` | int unsigned | no |  | auto_increment | PK |  |
| `nombre` | varchar(50) | no |  |  | UK |  |
| `descripcion` | text | sí |  |  |  |  |

**Referenciada por:**

- [usuarios](#usuarios).(rol_id) — `FK_9e519760a660751f4fa21453d3e` (1:N)

**Índices:**

- `UQ_a5be7aa67e759e347b1c6464e10` UNIQUE (nombre)

### security_events

Auditoría append-only de eventos de seguridad (invitaciones, roles, membresías, vistas del odontograma). Clínica opcional; solo ids, nunca texto clínico ni secretos.

- **Multitenancy:** Clínica opcional · **Clasificación:** auditoría · **Engine/collation:** InnoDB / utf8mb4_unicode_ci
- **Clave primaria:** (id)
- **Entidad:** `SecurityEvent` (src/identidad/entities/security-event.entity.ts) · **Migración:** `InvitationsAndEvents1800000000007`
- **Módulo Nest:** `src/organizacion/organizacion.module.ts` · **Servicios:** `src/identidad/security-events.service.ts`
- **DDL:** [ddl/security_events.ddl](ddl/security_events.ddl)

| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |
|---|---|---|---|---|---|---|
| `id` | int unsigned | no |  | auto_increment | PK |  |
| `event_type` | varchar(64) | no |  |  |  |  |
| `result` | varchar(20) | no |  |  |  |  |
| `actor_user_id` | int unsigned | sí |  |  | FK | `usuarios.id` |
| `subject_user_id` | int unsigned | sí |  |  | FK | `usuarios.id` |
| `clinic_id` | int unsigned | sí |  |  | FK | `clinics.id` |
| `invitation_id` | int unsigned | sí |  |  | FK | `clinic_invitations.id` |
| `details` | json | sí |  |  |  |  |
| `occurred_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) |  |  |  |

**Referencia a:**

- `fk_security_events_actor_user_id`: (actor_user_id) → [usuarios](#usuarios)(id) · 1:N, opcional · ON DELETE RESTRICT · Referencia a tabla compartida
- `fk_security_events_clinic_id`: (clinic_id) → [clinics](#clinics)(id) · 1:N, opcional · ON DELETE RESTRICT · Ancla al tenant (clinics)
- `fk_security_events_invitation_id`: (invitation_id) → [clinic_invitations](#clinic_invitations)(id) · 1:N, opcional · ON DELETE RESTRICT · FK simple entre tablas por clínica: la base NO garantiza la misma clínica
- `fk_security_events_subject_user_id`: (subject_user_id) → [usuarios](#usuarios)(id) · 1:N, opcional · ON DELETE RESTRICT · Referencia a tabla compartida

**Índices:**

- `idx_security_events_actor_user_id` (actor_user_id)
- `idx_security_events_clinic_occurred` (clinic_id, occurred_at)
- `idx_security_events_invitation_id` (invitation_id)
- `idx_security_events_subject_occurred` (subject_user_id, occurred_at)
- `idx_security_events_type_occurred` (event_type, occurred_at)

**CHECK:**

- `chk_security_events_event_type`: `(char_length(event_type) > 0)`
- `chk_security_events_result`: `(result in (_utf8mb4\'success\',_utf8mb4\'denied\',_utf8mb4\'failed\'))`

### user_platform_roles

Asignación de roles de plataforma a cuentas, con estado y revocación.

- **Multitenancy:** Compartida · **Clasificación:** identidad global · **Engine/collation:** InnoDB / utf8mb4_unicode_ci
- **Clave primaria:** (id)
- **Entidad:** `UserPlatformRole` (src/identidad/entities/user-platform-role.entity.ts) · **Migración:** `PlatformRoles1800000000004`
- **Módulo Nest:** `src/auth/auth.module.ts`, `src/organizacion/organizacion.module.ts` · **Servicios:** `src/clinica/employees.service.ts`, `src/identidad/platform-roles.service.ts`
- **DDL:** [ddl/user_platform_roles.ddl](ddl/user_platform_roles.ddl)

| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |
|---|---|---|---|---|---|---|
| `id` | int unsigned | no |  | auto_increment | PK |  |
| `user_id` | int unsigned | no |  |  | FK UK | `usuarios.id` |
| `role_id` | int unsigned | no |  |  | FK UK | `platform_roles.id` |
| `status` | varchar(20) | no | active |  |  |  |
| `revoked_at` | datetime(6) | sí |  |  |  |  |
| `version` | int unsigned | no | 1 |  |  |  |
| `created_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) |  |  |  |
| `updated_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) | on update CURRENT_TIMESTAMP(6) |  |  |

**Referencia a:**

- `fk_user_platform_roles_role_id`: (role_id) → [platform_roles](#platform_roles)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Entre tablas compartidas
- `fk_user_platform_roles_user_id`: (user_id) → [usuarios](#usuarios)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Entre tablas compartidas

**Índices:**

- `idx_user_platform_roles_role_id` (role_id)
- `uq_user_platform_roles_user_role` UNIQUE (user_id, role_id)

**CHECK:**

- `chk_user_platform_roles_revocation`: `(((status = _utf8mb4\'active\') and (revoked_at is null)) or ((status = _utf8mb4\'revoked\') and (revoked_at is not null)))`
- `chk_user_platform_roles_status`: `(status in (_utf8mb4\'active\',_utf8mb4\'revoked\'))`
- `chk_user_platform_roles_version`: `(version >= 1)`

### usuarios

Cuenta de acceso global (correo normalizado, hash de contraseña, estado de cuenta y versiones email/authz). Una cuenta puede pertenecer a varias clínicas mediante membresías.

- **Multitenancy:** Compartida · **Clasificación:** identidad global · **Engine/collation:** InnoDB / utf8mb4_unicode_ci
- **Clave primaria:** (id)
- **Entidad:** `Usuario` (src/gestion/usuarios/entities/usuario.entity.ts) · **Migración:** `IdentityLegacyBaseline1800000000001` (modificada por `AccountAndGeographicKeys1800000000002`)
- **Módulo Nest:** `src/auth/auth.module.ts`, `src/gestion/usuarios/usuarios.module.ts`, `src/organizacion/organizacion.module.ts` · **Servicios:** `src/auth/auth.service.ts`, `src/clinica/employees.service.ts`, `src/gestion/usuarios/usuarios.service.ts`, `src/identidad/email-verification.service.ts`, `src/organizacion/clinic-invitations.service.ts`, `src/organizacion/clinic-members.service.ts`
- **DDL:** [ddl/usuarios.ddl](ddl/usuarios.ddl)

| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |
|---|---|---|---|---|---|---|
| `id` | int unsigned | no |  | auto_increment | PK |  |
| `email` | varchar(255) | no |  |  | UK |  |
| `password` | varchar(255) | no |  |  |  |  |
| `persona_id` | int unsigned | no |  |  | FK | `personas.id` |
| `rol_id` | int unsigned | sí |  |  | FK | `roles.id` |
| `fecha_creacion` | timestamp | no | CURRENT_TIMESTAMP |  |  |  |
| `activo` | tinyint | no | 0 |  |  |  |
| `es_temporal` | tinyint | no | 0 |  |  |  |
| `email_normalized` | varchar(255) | no |  |  | UK |  |
| `account_status` | varchar(20) | no | pending_email |  |  |  |
| `email_verified_at` | datetime(6) | sí |  |  |  |  |
| `email_version` | int unsigned | no | 1 |  |  |  |
| `authz_version` | int unsigned | no | 1 |  |  |  |

**Referencia a:**

- `FK_899199fd151861c079720cc508f`: (persona_id) → [personas](#personas)(id) · 1:N, obligatoria · ON DELETE NO ACTION · Entre tablas compartidas
- `FK_9e519760a660751f4fa21453d3e`: (rol_id) → [roles](#roles)(id) · 1:N, opcional · ON DELETE NO ACTION · Entre tablas compartidas

**Referenciada por:**

- [clinic_agenda_settings](#clinic_agenda_settings).(updated_by) — `fk_clinic_agenda_settings_updated_by` (1:N)
- [clinic_invitations](#clinic_invitations).(accepted_by) — `fk_clinic_invitations_accepted_by` (1:N)
- [clinic_invitations](#clinic_invitations).(invited_by) — `fk_clinic_invitations_invited_by` (1:N)
- [clinic_invitations](#clinic_invitations).(invited_user_id) — `fk_clinic_invitations_invited_user_id` (1:N)
- [clinic_invitations](#clinic_invitations).(revoked_by) — `fk_clinic_invitations_revoked_by` (1:N)
- [clinic_memberships](#clinic_memberships).(user_id) — `fk_clinic_memberships_user_id` (1:N)
- [clinic_personas](#clinic_personas).(created_by) — `fk_clinic_personas_created_by` (1:N)
- [consultas](#consultas).(created_by) — `fk_consultas_created_by` (1:N)
- [consultas](#consultas).(updated_by) — `fk_consultas_updated_by` (1:N)
- [diagnosticos](#diagnosticos).(created_by) — `fk_diagnosticos_created_by` (1:N)
- [email_verification_tokens](#email_verification_tokens).(user_id) — `fk_email_verification_tokens_user_id` (1:N)
- [odontograma_registros](#odontograma_registros).(cerrado_by) — `fk_odontograma_registros_cerrado_by` (1:N)
- [odontograma_registros](#odontograma_registros).(created_by) — `fk_odontograma_registros_created_by` (1:N)
- [odontogramas](#odontogramas).(updated_by) — `fk_odontogramas_updated_by` (1:N)
- [paciente_antecedentes](#paciente_antecedentes).(updated_by) — `fk_paciente_antecedentes_updated_by` (1:N)
- [pacientes](#pacientes).(created_by) — `fk_pacientes_created_by` (1:N)
- [password_reset_tokens](#password_reset_tokens).(usuario_id) — `fk_password_reset_tokens_usuario_id` (1:N)
- [plan_items](#plan_items).(created_by) — `fk_plan_items_created_by` (1:N)
- [plan_items](#plan_items).(updated_by) — `fk_plan_items_updated_by` (1:N)
- [plan_versiones](#plan_versiones).(created_by) — `fk_plan_versiones_created_by` (1:N)
- [planes_tratamiento](#planes_tratamiento).(created_by) — `fk_planes_tratamiento_created_by` (1:N)
- [planes_tratamiento](#planes_tratamiento).(updated_by) — `fk_planes_tratamiento_updated_by` (1:N)
- [profesional_horarios](#profesional_horarios).(created_by) — `fk_profesional_horarios_created_by` (1:N)
- [profesionales](#profesionales).(created_by) — `fk_profesionales_created_by` (1:N)
- [refresh_tokens](#refresh_tokens).(usuario_id) — `fk_refresh_tokens_usuario_id` (1:N)
- [security_events](#security_events).(actor_user_id) — `fk_security_events_actor_user_id` (1:N)
- [security_events](#security_events).(subject_user_id) — `fk_security_events_subject_user_id` (1:N)
- [turnos](#turnos).(created_by) — `fk_turnos_created_by` (1:N)
- [turnos](#turnos).(updated_by) — `fk_turnos_updated_by` (1:N)
- [user_platform_roles](#user_platform_roles).(user_id) — `fk_user_platform_roles_user_id` (1:N)

**Índices:**

- `idx_usuarios_persona_id` (persona_id)
- `idx_usuarios_rol_id` (rol_id)
- `UQ_446adfc18b35418aac32ae0b7b5` UNIQUE (email)
- `uq_usuarios_email_normalized` UNIQUE (email_normalized)

**CHECK:**

- `chk_usuarios_account_status`: `(account_status in (_utf8mb4\'pending_email\',_utf8mb4\'active\',_utf8mb4\'suspended\',_utf8mb4\'disabled\'))`
- `chk_usuarios_activo_proyeccion`: `((activo in (0,1)) and (activo = (account_status = _utf8mb4\'active\')))`
- `chk_usuarios_email_normalized`: `((char_length(email_normalized) > 0) and (email_normalized = lower(trim(email_normalized))))`
- `chk_usuarios_verificacion_estado`: `(((account_status = _utf8mb4\'active\') and (email_verified_at is not null)) or ((account_status = _utf8mb4\'pending_email\') and (email_verified_at is null)) or (account_status in (_utf8mb4\'suspended\',_utf8mb4\'disabled\')))`
- `chk_usuarios_versiones`: `((email_version >= 1) and (authz_version >= 1))`

## Referenciales

Catálogos heredados globales: geografía (países, departamentos, ciudades) y tipos de documento.

Módulos responsables: `src/referenciales`. Diagrama: [der/referenciales.mmd](der/referenciales.mmd).

### ciudades

Ciudades de un departamento. Vacía en test: la ciudad del paciente es texto libre.

- **Multitenancy:** Compartida · **Clasificación:** catálogo global · **Engine/collation:** InnoDB / utf8mb4_unicode_ci
- **Clave primaria:** (id)
- **Entidad:** `Ciudad` (src/referenciales/geograficos/ciudad/entities/ciudad.entity.ts) · **Migración:** `IdentityLegacyBaseline1800000000001` (modificada por `AccountAndGeographicKeys1800000000002`)
- **Módulo Nest:** `src/referenciales/geograficos/ciudad/ciudad.module.ts` · **Servicios:** `src/referenciales/geograficos/ciudad/ciudad.service.ts`
- **DDL:** [ddl/ciudades.ddl](ddl/ciudades.ddl)

| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |
|---|---|---|---|---|---|---|
| `id` | int unsigned | no |  | auto_increment | PK |  |
| `nombre` | varchar(100) | no |  |  |  |  |
| `departamento_id` | int unsigned | no |  |  | FK UK | `departamentos.id` |
| `codigo_aplicacion` | varchar(64) | no |  |  | UK |  |
| `codigo_oficial` | varchar(32) | sí |  |  | UK |  |

**Referencia a:**

- `fk_ciudades_departamento_id`: (departamento_id) → [departamentos](#departamentos)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Entre tablas compartidas

**Referenciada por:**

- [personas](#personas).(ciudad_id) — `fk_personas_ciudad_id` (1:N)

**Índices:**

- `idx_ciudades_departamento_id` (departamento_id)
- `uq_ciudades_departamento_codigo_aplicacion` UNIQUE (departamento_id, codigo_aplicacion)
- `uq_ciudades_departamento_codigo_oficial` UNIQUE (departamento_id, codigo_oficial)

### departamentos

Departamentos (o capital) de un país.

- **Multitenancy:** Compartida · **Clasificación:** catálogo global · **Engine/collation:** InnoDB / utf8mb4_unicode_ci
- **Clave primaria:** (id)
- **Entidad:** `Departamento` (src/referenciales/geograficos/departamento/entities/departamento.entity.ts) · **Migración:** `IdentityLegacyBaseline1800000000001` (modificada por `AccountAndGeographicKeys1800000000002`)
- **Módulo Nest:** `src/referenciales/geograficos/departamento/departamento.module.ts` · **Servicios:** `src/referenciales/geograficos/departamento/departamento.service.ts`
- **DDL:** [ddl/departamentos.ddl](ddl/departamentos.ddl)

| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |
|---|---|---|---|---|---|---|
| `id` | int unsigned | no |  | auto_increment | PK |  |
| `nombre` | varchar(100) | no |  |  |  |  |
| `pais_id` | int unsigned | no |  |  | FK UK | `paises.id` |
| `codigo_aplicacion` | varchar(64) | no |  |  | UK |  |
| `codigo_oficial` | varchar(32) | sí |  |  | UK |  |
| `tipo` | varchar(20) | no | department |  |  |  |

**Referencia a:**

- `fk_departamentos_pais_id`: (pais_id) → [paises](#paises)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Entre tablas compartidas

**Referenciada por:**

- [ciudades](#ciudades).(departamento_id) — `fk_ciudades_departamento_id` (1:N)

**Índices:**

- `idx_departamentos_pais_id` (pais_id)
- `uq_departamentos_pais_codigo_aplicacion` UNIQUE (pais_id, codigo_aplicacion)
- `uq_departamentos_pais_codigo_oficial` UNIQUE (pais_id, codigo_oficial)

**CHECK:**

- `chk_departamentos_tipo`: `(tipo in (_utf8mb4\'department\',_utf8mb4\'capital\'))`

### paises

Países con código de aplicación y código oficial.

- **Multitenancy:** Compartida · **Clasificación:** catálogo global · **Engine/collation:** InnoDB / utf8mb4_unicode_ci
- **Clave primaria:** (id)
- **Entidad:** `Pais` (src/referenciales/geograficos/pais/entities/pais.entity.ts) · **Migración:** `IdentityLegacyBaseline1800000000001` (modificada por `AccountAndGeographicKeys1800000000002`)
- **Módulo Nest:** `src/referenciales/geograficos/pais/pais.module.ts` · **Servicios:** `src/referenciales/geograficos/pais/pais.service.ts`
- **DDL:** [ddl/paises.ddl](ddl/paises.ddl)

| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |
|---|---|---|---|---|---|---|
| `id` | int unsigned | no |  | auto_increment | PK |  |
| `nombre` | varchar(100) | no |  |  | UK |  |
| `codigo_aplicacion` | varchar(64) | no |  |  | UK |  |
| `codigo_oficial` | varchar(32) | sí |  |  | UK |  |

**Referenciada por:**

- [departamentos](#departamentos).(pais_id) — `fk_departamentos_pais_id` (1:N)

**Índices:**

- `uq_paises_codigo_aplicacion` UNIQUE (codigo_aplicacion)
- `uq_paises_codigo_oficial` UNIQUE (codigo_oficial)
- `uq_paises_nombre` UNIQUE (nombre)

### tipos_documento

Tipos de documento heredados. Vacía en test: clinic_personas usa códigos fijos (ci, pasaporte, extranjero, otro).

- **Multitenancy:** Compartida · **Clasificación:** catálogo global · **Engine/collation:** InnoDB / utf8mb4_unicode_ci
- **Clave primaria:** (id)
- **Entidad:** `TipoDocumento` (src/referenciales/parametros/tipos-documento/entities/tipos-documento.entity.ts) · **Migración:** `IdentityLegacyBaseline1800000000001`
- **Módulo Nest:** `src/referenciales/parametros/tipos-documento/tipos-documento.module.ts` · **Servicios:** `src/referenciales/parametros/tipos-documento/tipos-documento.service.ts`
- **DDL:** [ddl/tipos_documento.ddl](ddl/tipos_documento.ddl)

| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |
|---|---|---|---|---|---|---|
| `id` | int unsigned | no |  | auto_increment | PK |  |
| `nombre` | varchar(100) | no |  |  | UK |  |
| `codigo` | varchar(10) | no |  |  | UK |  |

**Referenciada por:**

- [persona_documentos](#persona_documentos).(tipo_documento_id) — `fk_persona_documentos_tipo_documento_id` (1:N)

**Índices:**

- `uq_tipos_documento_codigo` UNIQUE (codigo)
- `uq_tipos_documento_nombre` UNIQUE (nombre)

## Organización y multitenancy

Clínicas (raíz del tenant), membresías multirrol, catálogo global de roles y permisos clínicos, empleados e invitaciones.

Módulos responsables: `src/organizacion`. Diagrama: [der/organizacion.mmd](der/organizacion.mmd).

### clinic_employees

Empleado de la clínica con código propio y membresía opcional (un empleado puede no tener acceso).

- **Multitenancy:** Por clínica · **Clasificación:** por clínica · **Engine/collation:** InnoDB / utf8mb4_unicode_ci
- **Clave primaria:** (id)
- **Entidad:** `ClinicEmployee` (src/organizacion/entities/clinic-employee.entity.ts) · **Migración:** `MembershipsAndEmployees1800000000006` (modificada por `ClinicEmployeesPersona1800000000015`)
- **Módulo Nest:** `src/clinica/clinica.module.ts` · **Servicios:** `src/clinica/employees.service.ts`, `src/clinica/personas.service.ts`
- **DDL:** [ddl/clinic_employees.ddl](ddl/clinic_employees.ddl)

| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |
|---|---|---|---|---|---|---|
| `id` | int unsigned | no |  | auto_increment | PK UK |  |
| `clinic_id` | int unsigned | no |  |  | FK UK | `clinics.id`, `clinic_memberships.clinic_id` |
| `membership_id` | int unsigned | sí |  |  | FK UK | `clinic_memberships.id` |
| `employee_code` | varchar(64) | no |  |  | UK |  |
| `display_name` | varchar(150) | no |  |  |  |  |
| `status` | varchar(20) | no |  |  |  |  |
| `created_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) |  |  |  |
| `updated_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) | on update CURRENT_TIMESTAMP(6) |  |  |

**Referencia a:**

- `fk_clinic_employees_clinic_id`: (clinic_id) → [clinics](#clinics)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Ancla al tenant (clinics)
- `fk_clinic_employees_membership`: (clinic_id, membership_id) → [clinic_memberships](#clinic_memberships)(clinic_id, id) · 1:1, opcional · ON DELETE RESTRICT · FK compuesta con clinic_id: la base garantiza la misma clínica

**Índices:**

- `uq_clinic_employees_clinic_employee_code` UNIQUE (clinic_id, employee_code)
- `uq_clinic_employees_clinic_id_id` UNIQUE (clinic_id, id)
- `uq_clinic_employees_clinic_membership` UNIQUE (clinic_id, membership_id)

**CHECK:**

- `chk_clinic_employees_status`: `(status in (_utf8mb4\'active\',_utf8mb4\'inactive\'))`

### clinic_invitation_roles

Roles que otorgará la invitación al aceptarse.

- **Multitenancy:** Por clínica · **Clasificación:** por clínica · **Engine/collation:** InnoDB / utf8mb4_unicode_ci
- **Clave primaria:** (clinic_id, invitation_id, clinic_role_id)
- **Entidad:** `ClinicInvitationRole` (src/organizacion/entities/clinic-invitation-role.entity.ts) · **Migración:** `InvitationsAndEvents1800000000007`
- **Módulo Nest:** `src/organizacion/organizacion.module.ts` · **Servicios:** `src/organizacion/clinic-invitations.service.ts`
- **DDL:** [ddl/clinic_invitation_roles.ddl](ddl/clinic_invitation_roles.ddl)

| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |
|---|---|---|---|---|---|---|
| `clinic_id` | int unsigned | no |  |  | PK FK | `clinic_invitations.clinic_id` |
| `invitation_id` | int unsigned | no |  |  | PK FK | `clinic_invitations.id` |
| `clinic_role_id` | int unsigned | no |  |  | PK FK | `clinic_roles.id` |
| `created_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) |  |  |  |

**Referencia a:**

- `fk_clinic_invitation_roles_clinic_role_id`: (clinic_role_id) → [clinic_roles](#clinic_roles)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Referencia a tabla compartida
- `fk_clinic_invitation_roles_invitation`: (clinic_id, invitation_id) → [clinic_invitations](#clinic_invitations)(clinic_id, id) · 1:N, obligatoria · ON DELETE RESTRICT · FK compuesta con clinic_id: la base garantiza la misma clínica

**Índices:**

- `idx_clinic_invitation_roles_clinic_role_id` (clinic_role_id)

### clinic_invitations

Invitación por correo a una clínica (único alta de cuentas). Solo hash del token; una pendiente por clínica y correo.

- **Multitenancy:** Por clínica · **Clasificación:** por clínica · **Engine/collation:** InnoDB / utf8mb4_unicode_ci
- **Clave primaria:** (id)
- **Entidad:** `ClinicInvitation` (src/organizacion/entities/clinic-invitation.entity.ts) · **Migración:** `InvitationsAndEvents1800000000007`
- **Módulo Nest:** `src/organizacion/organizacion.module.ts` · **Servicios:** `src/organizacion/clinic-invitations.service.ts`
- **DDL:** [ddl/clinic_invitations.ddl](ddl/clinic_invitations.ddl)

| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |
|---|---|---|---|---|---|---|
| `id` | int unsigned | no |  | auto_increment | PK UK |  |
| `clinic_id` | int unsigned | no |  |  | FK UK | `clinics.id` |
| `email_normalized` | varchar(255) | no |  |  | UK |  |
| `invited_user_id` | int unsigned | sí |  |  | FK | `usuarios.id` |
| `invited_by` | int unsigned | no |  |  | FK | `usuarios.id` |
| `token_hash` | binary(32) | no |  |  | UK |  |
| `status` | varchar(20) | no |  |  |  |  |
| `active_slot` | tinyint unsigned | sí |  |  | UK |  |
| `created_at` | datetime(6) | no |  |  |  |  |
| `expires_at` | datetime(6) | no |  |  |  |  |
| `last_sent_at` | datetime(6) | sí |  |  |  |  |
| `resend_count` | smallint unsigned | no | 0 |  |  |  |
| `accepted_at` | datetime(6) | sí |  |  |  |  |
| `accepted_by` | int unsigned | sí |  |  | FK | `usuarios.id` |
| `revoked_at` | datetime(6) | sí |  |  |  |  |
| `revoked_by` | int unsigned | sí |  |  | FK | `usuarios.id` |
| `updated_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) | on update CURRENT_TIMESTAMP(6) |  |  |

**Referencia a:**

- `fk_clinic_invitations_accepted_by`: (accepted_by) → [usuarios](#usuarios)(id) · 1:N, opcional · ON DELETE RESTRICT · Referencia a tabla compartida
- `fk_clinic_invitations_clinic_id`: (clinic_id) → [clinics](#clinics)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Ancla al tenant (clinics)
- `fk_clinic_invitations_invited_by`: (invited_by) → [usuarios](#usuarios)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Referencia a tabla compartida
- `fk_clinic_invitations_invited_user_id`: (invited_user_id) → [usuarios](#usuarios)(id) · 1:N, opcional · ON DELETE RESTRICT · Referencia a tabla compartida
- `fk_clinic_invitations_revoked_by`: (revoked_by) → [usuarios](#usuarios)(id) · 1:N, opcional · ON DELETE RESTRICT · Referencia a tabla compartida

**Referenciada por:**

- [clinic_invitation_roles](#clinic_invitation_roles).(clinic_id, invitation_id) — `fk_clinic_invitation_roles_invitation` (1:N)
- [security_events](#security_events).(invitation_id) — `fk_security_events_invitation_id` (1:N)

**Índices:**

- `idx_clinic_invitations_accepted_by` (accepted_by)
- `idx_clinic_invitations_email_status` (email_normalized, status)
- `idx_clinic_invitations_invited_by` (invited_by)
- `idx_clinic_invitations_invited_user_id` (invited_user_id)
- `idx_clinic_invitations_revoked_by` (revoked_by)
- `uq_clinic_invitations_clinic_email_slot` UNIQUE (clinic_id, email_normalized, active_slot)
- `uq_clinic_invitations_clinic_id_id` UNIQUE (clinic_id, id)
- `uq_clinic_invitations_token_hash` UNIQUE (token_hash)

**CHECK:**

- `chk_clinic_invitations_email_normalized`: `((char_length(email_normalized) > 0) and (email_normalized = lower(trim(email_normalized))))`
- `chk_clinic_invitations_expiry`: `(expires_at > created_at)`
- `chk_clinic_invitations_state`: `(((status = _utf8mb4\'pending\') and (active_slot is not null) and (active_slot = 1) and (accepted_at is null) and (accepted_by is null) and (revoked_at is null) and (revoked_by is null)) or ((status = _utf8mb4\'accepted\') and (active_slot is null) and (accepted_at is not null) and (accepted_by is not null) and (revoked_at is null) and (revoked_by is null)) or ((status = _utf8mb4\'revoked\') and (active_slot is null) and (revoked_at is not null) and (accepted_at is null) and (accepted_by is null)))`
- `chk_clinic_invitations_status`: `(status in (_utf8mb4\'pending\',_utf8mb4\'accepted\',_utf8mb4\'revoked\'))`

### clinic_membership_roles

Roles asignados a una membresía (multirrol). Los permisos efectivos son la unión.

- **Multitenancy:** Por clínica · **Clasificación:** por clínica · **Engine/collation:** InnoDB / utf8mb4_unicode_ci
- **Clave primaria:** (clinic_id, membership_id, clinic_role_id)
- **Entidad:** `ClinicMembershipRole` (src/organizacion/entities/clinic-membership-role.entity.ts) · **Migración:** `MembershipsAndEmployees1800000000006`
- **Módulo Nest:** `src/organizacion/organizacion.module.ts` · **Servicios:** `src/clinica/employees.service.ts`, `src/organizacion/clinic-invitations.service.ts`, `src/organizacion/clinic-members.service.ts`
- **DDL:** [ddl/clinic_membership_roles.ddl](ddl/clinic_membership_roles.ddl)

| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |
|---|---|---|---|---|---|---|
| `clinic_id` | int unsigned | no |  |  | PK FK | `clinic_memberships.clinic_id` |
| `membership_id` | int unsigned | no |  |  | PK FK | `clinic_memberships.id` |
| `clinic_role_id` | int unsigned | no |  |  | PK FK | `clinic_roles.id` |
| `status` | varchar(20) | no |  |  |  |  |
| `revoked_at` | datetime(6) | sí |  |  |  |  |
| `created_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) |  |  |  |
| `updated_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) | on update CURRENT_TIMESTAMP(6) |  |  |

**Referencia a:**

- `fk_clinic_membership_roles_clinic_role_id`: (clinic_role_id) → [clinic_roles](#clinic_roles)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Referencia a tabla compartida
- `fk_clinic_membership_roles_membership`: (clinic_id, membership_id) → [clinic_memberships](#clinic_memberships)(clinic_id, id) · 1:N, obligatoria · ON DELETE RESTRICT · FK compuesta con clinic_id: la base garantiza la misma clínica

**Índices:**

- `idx_clinic_membership_roles_clinic_role_id` (clinic_role_id)

**CHECK:**

- `chk_clinic_membership_roles_revocation`: `(((status = _utf8mb4\'active\') and (revoked_at is null)) or ((status = _utf8mb4\'revoked\') and (revoked_at is not null)))`
- `chk_clinic_membership_roles_status`: `(status in (_utf8mb4\'active\',_utf8mb4\'revoked\'))`

### clinic_memberships

Pertenencia de una cuenta a una clínica, con estado (active, suspended, revoked) y authz_version para invalidar sesiones.

- **Multitenancy:** Por clínica · **Clasificación:** por clínica · **Engine/collation:** InnoDB / utf8mb4_unicode_ci
- **Clave primaria:** (id)
- **Entidad:** `ClinicMembership` (src/organizacion/entities/clinic-membership.entity.ts) · **Migración:** `MembershipsAndEmployees1800000000006`
- **Módulo Nest:** `src/organizacion/organizacion.module.ts` · **Servicios:** `src/clinica/employees.service.ts`, `src/clinica/professionals.service.ts`, `src/organizacion/clinic-invitations.service.ts`, `src/organizacion/clinic-members.service.ts`
- **DDL:** [ddl/clinic_memberships.ddl](ddl/clinic_memberships.ddl)

| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |
|---|---|---|---|---|---|---|
| `id` | int unsigned | no |  | auto_increment | PK UK |  |
| `clinic_id` | int unsigned | no |  |  | FK UK | `clinics.id` |
| `user_id` | int unsigned | no |  |  | FK UK | `usuarios.id` |
| `status` | varchar(20) | no |  |  |  |  |
| `authz_version` | int unsigned | no | 1 |  |  |  |
| `suspended_at` | datetime(6) | sí |  |  |  |  |
| `revoked_at` | datetime(6) | sí |  |  |  |  |
| `created_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) |  |  |  |
| `updated_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) | on update CURRENT_TIMESTAMP(6) |  |  |

**Referencia a:**

- `fk_clinic_memberships_clinic_id`: (clinic_id) → [clinics](#clinics)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Ancla al tenant (clinics)
- `fk_clinic_memberships_user_id`: (user_id) → [usuarios](#usuarios)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Referencia a tabla compartida

**Referenciada por:**

- [clinic_employees](#clinic_employees).(clinic_id, membership_id) — `fk_clinic_employees_membership` (1:1)
- [clinic_membership_roles](#clinic_membership_roles).(clinic_id, membership_id) — `fk_clinic_membership_roles_membership` (1:N)
- [profesionales](#profesionales).(clinic_id, membership_id) — `fk_profesionales_membership` (1:1)

**Índices:**

- `idx_clinic_memberships_user_id_status` (user_id, status)
- `uq_clinic_memberships_clinic_id_id` UNIQUE (clinic_id, id)
- `uq_clinic_memberships_clinic_user` UNIQUE (clinic_id, user_id)

**CHECK:**

- `chk_clinic_memberships_authz_version`: `(authz_version >= 1)`
- `chk_clinic_memberships_status`: `(status in (_utf8mb4\'active\',_utf8mb4\'suspended\',_utf8mb4\'revoked\'))`
- `chk_clinic_memberships_status_dates`: `(((status = _utf8mb4\'active\') and (suspended_at is null) and (revoked_at is null)) or ((status = _utf8mb4\'suspended\') and (suspended_at is not null) and (revoked_at is null)) or ((status = _utf8mb4\'revoked\') and (revoked_at is not null)))`

### clinic_permissions

Catálogo global de permisos clínicos (p. ej. clinic.patients.read, clinic.records.write).

- **Multitenancy:** Compartida · **Clasificación:** catálogo global · **Engine/collation:** InnoDB / utf8mb4_unicode_ci
- **Clave primaria:** (id)
- **Entidad:** `ClinicPermission` (src/organizacion/entities/clinic-permission.entity.ts) · **Migración:** `ClinicsAndRoles1800000000005`
- **Módulo Nest:** — · **Servicios:** —
- **DDL:** [ddl/clinic_permissions.ddl](ddl/clinic_permissions.ddl)

| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |
|---|---|---|---|---|---|---|
| `id` | int unsigned | no |  | auto_increment | PK |  |
| `code` | varchar(100) | no |  |  | UK |  |
| `name` | varchar(150) | no |  |  |  |  |
| `description` | text | sí |  |  |  |  |
| `created_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) |  |  |  |
| `updated_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) | on update CURRENT_TIMESTAMP(6) |  |  |

**Referenciada por:**

- [clinic_role_permissions](#clinic_role_permissions).(permission_id) — `fk_clinic_role_permissions_permission_id` (1:N)

**Índices:**

- `uq_clinic_permissions_code` UNIQUE (code)

### clinic_role_permissions

Matriz global rol → permiso, igual para todas las clínicas.

- **Multitenancy:** Compartida · **Clasificación:** catálogo global · **Engine/collation:** InnoDB / utf8mb4_unicode_ci
- **Clave primaria:** (id)
- **Entidad:** `ClinicRolePermission` (src/organizacion/entities/clinic-role-permission.entity.ts) · **Migración:** `ClinicsAndRoles1800000000005`
- **Módulo Nest:** — · **Servicios:** —
- **DDL:** [ddl/clinic_role_permissions.ddl](ddl/clinic_role_permissions.ddl)

| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |
|---|---|---|---|---|---|---|
| `id` | int unsigned | no |  | auto_increment | PK |  |
| `role_id` | int unsigned | no |  |  | FK UK | `clinic_roles.id` |
| `permission_id` | int unsigned | no |  |  | FK UK | `clinic_permissions.id` |
| `created_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) |  |  |  |

**Referencia a:**

- `fk_clinic_role_permissions_permission_id`: (permission_id) → [clinic_permissions](#clinic_permissions)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Entre tablas compartidas
- `fk_clinic_role_permissions_role_id`: (role_id) → [clinic_roles](#clinic_roles)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Entre tablas compartidas

**Índices:**

- `idx_clinic_role_permissions_permission_id` (permission_id)
- `uq_clinic_role_permissions_role_permission` UNIQUE (role_id, permission_id)

### clinic_roles

Catálogo global de roles de clínica (clinic_admin, dentist, staff_future).

- **Multitenancy:** Compartida · **Clasificación:** catálogo global · **Engine/collation:** InnoDB / utf8mb4_unicode_ci
- **Clave primaria:** (id)
- **Entidad:** `ClinicRole` (src/organizacion/entities/clinic-role.entity.ts) · **Migración:** `ClinicsAndRoles1800000000005`
- **Módulo Nest:** `src/organizacion/organizacion.module.ts` · **Servicios:** `src/clinica/employees.service.ts`, `src/organizacion/clinic-invitations.service.ts`, `src/organizacion/clinic-members.service.ts`
- **DDL:** [ddl/clinic_roles.ddl](ddl/clinic_roles.ddl)

| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |
|---|---|---|---|---|---|---|
| `id` | int unsigned | no |  | auto_increment | PK |  |
| `code` | varchar(64) | no |  |  | UK |  |
| `name` | varchar(100) | no |  |  |  |  |
| `description` | text | sí |  |  |  |  |
| `created_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) |  |  |  |
| `updated_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) | on update CURRENT_TIMESTAMP(6) |  |  |

**Referenciada por:**

- [clinic_invitation_roles](#clinic_invitation_roles).(clinic_role_id) — `fk_clinic_invitation_roles_clinic_role_id` (1:N)
- [clinic_membership_roles](#clinic_membership_roles).(clinic_role_id) — `fk_clinic_membership_roles_clinic_role_id` (1:N)
- [clinic_role_permissions](#clinic_role_permissions).(role_id) — `fk_clinic_role_permissions_role_id` (1:N)

**Índices:**

- `uq_clinic_roles_code` UNIQUE (code)

### clinics

Clínica: raíz del aislamiento multitenancy. Toda tabla por clínica referencia clinics.id mediante clinic_id.

- **Multitenancy:** Raíz del tenant · **Clasificación:** raíz del tenant · **Engine/collation:** InnoDB / utf8mb4_unicode_ci
- **Clave primaria:** (id)
- **Entidad:** `Clinic` (src/organizacion/entities/clinic.entity.ts) · **Migración:** `ClinicsAndRoles1800000000005`
- **Módulo Nest:** `src/organizacion/organizacion.module.ts` · **Servicios:** `src/clinica/patients.service.ts`, `src/organizacion/clinic-invitations.service.ts`, `src/organizacion/clinic-members.service.ts`, `src/organizacion/platform-clinics.service.ts`
- **DDL:** [ddl/clinics.ddl](ddl/clinics.ddl)

| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |
|---|---|---|---|---|---|---|
| `id` | int unsigned | no |  | auto_increment | PK |  |
| `name` | varchar(150) | no |  |  |  |  |
| `code` | varchar(64) | sí |  |  | UK |  |
| `status` | varchar(20) | no |  |  |  |  |
| `created_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) |  |  |  |
| `updated_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) | on update CURRENT_TIMESTAMP(6) |  |  |

**Referenciada por:**

- [clinic_agenda_settings](#clinic_agenda_settings).(clinic_id) — `fk_clinic_agenda_settings_clinic_id` (1:1)
- [clinic_employees](#clinic_employees).(clinic_id) — `fk_clinic_employees_clinic_id` (1:N)
- [clinic_invitations](#clinic_invitations).(clinic_id) — `fk_clinic_invitations_clinic_id` (1:N)
- [clinic_memberships](#clinic_memberships).(clinic_id) — `fk_clinic_memberships_clinic_id` (1:N)
- [clinic_personas](#clinic_personas).(clinic_id) — `fk_clinic_personas_clinic_id` (1:N)
- [consultas](#consultas).(clinic_id) — `fk_consultas_clinic_id` (1:N)
- [diagnosticos](#diagnosticos).(clinic_id) — `fk_diagnosticos_clinic_id` (1:N)
- [odontograma_registros](#odontograma_registros).(clinic_id) — `fk_odontograma_registros_clinic_id` (1:N)
- [odontogramas](#odontogramas).(clinic_id) — `fk_odontogramas_clinic_id` (1:N)
- [paciente_antecedentes](#paciente_antecedentes).(clinic_id) — `fk_paciente_antecedentes_clinic_id` (1:N)
- [pacientes](#pacientes).(clinic_id) — `fk_pacientes_clinic_id` (1:N)
- [plan_items](#plan_items).(clinic_id) — `fk_plan_items_clinic_id` (1:N)
- [plan_versiones](#plan_versiones).(clinic_id) — `fk_plan_versiones_clinic_id` (1:N)
- [planes_tratamiento](#planes_tratamiento).(clinic_id) — `fk_planes_tratamiento_clinic_id` (1:N)
- [profesional_horarios](#profesional_horarios).(clinic_id) — `fk_profesional_horarios_clinic_id` (1:N)
- [profesionales](#profesionales).(clinic_id) — `fk_profesionales_clinic_id` (1:N)
- [security_events](#security_events).(clinic_id) — `fk_security_events_clinic_id` (1:N)
- [turnos](#turnos).(clinic_id) — `fk_turnos_clinic_id` (1:N)

**Índices:**

- `uq_clinics_code` UNIQUE (code)

**CHECK:**

- `chk_clinics_status`: `(status in (_utf8mb4\'active\',_utf8mb4\'suspended\',_utf8mb4\'disabled\'))`

## Pacientes y profesionales

Persona por clínica (clinic_personas) y sus roles: paciente y profesional. La tabla global personas no se usa para esto.

Módulos responsables: `src/clinica`. Diagrama: [der/personas.mmd](der/personas.mmd).

### clinic_personas

Identidad civil dentro de una clínica (nombre, documento, contacto). Sin datos clínicos. El mismo documento puede repetirse entre clínicas, no dentro de una.

- **Multitenancy:** Por clínica · **Clasificación:** por clínica · **Engine/collation:** InnoDB / utf8mb4_unicode_ci
- **Clave primaria:** (id)
- **Entidad:** `ClinicPersona` (src/clinica/entities/clinic-persona.entity.ts) · **Migración:** `ClinicPersonasPatientsProfessionals1800000000009`
- **Módulo Nest:** `src/clinica/clinica.module.ts` · **Servicios:** `src/clinica/appointments.service.ts`, `src/clinica/clinical-records.service.ts`, `src/clinica/employees.service.ts`, `src/clinica/odontogram.service.ts`, `src/clinica/patients.service.ts`, `src/clinica/personas.service.ts`, `src/clinica/professionals.service.ts`, `src/clinica/treatments.service.ts`
- **DDL:** [ddl/clinic_personas.ddl](ddl/clinic_personas.ddl)

| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |
|---|---|---|---|---|---|---|
| `id` | int unsigned | no |  | auto_increment | PK UK |  |
| `clinic_id` | int unsigned | no |  |  | FK UK | `clinics.id` |
| `nombre` | varchar(100) | no |  |  |  |  |
| `apellido` | varchar(100) | no |  |  |  |  |
| `documento_tipo` | varchar(20) | sí |  |  | UK |  |
| `documento_numero` | varchar(50) | sí |  |  | UK |  |
| `fecha_nacimiento` | date | sí |  |  |  |  |
| `telefono` | varchar(30) | sí |  |  |  |  |
| `email` | varchar(255) | sí |  |  |  |  |
| `direccion` | varchar(255) | sí |  |  |  |  |
| `ciudad` | varchar(100) | sí |  |  |  |  |
| `status` | varchar(20) | no |  |  |  |  |
| `created_by` | int unsigned | no |  |  | FK | `usuarios.id` |
| `created_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) |  |  |  |
| `updated_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) | on update CURRENT_TIMESTAMP(6) |  |  |

**Referencia a:**

- `fk_clinic_personas_clinic_id`: (clinic_id) → [clinics](#clinics)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Ancla al tenant (clinics)
- `fk_clinic_personas_created_by`: (created_by) → [usuarios](#usuarios)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Referencia a tabla compartida

**Referenciada por:**

- [pacientes](#pacientes).(clinic_id, persona_id) — `fk_pacientes_persona` (1:1)
- [pacientes](#pacientes).(clinic_id, responsable_persona_id) — `fk_pacientes_responsable` (1:N)
- [profesionales](#profesionales).(clinic_id, persona_id) — `fk_profesionales_persona` (1:1)

**Índices:**

- `fk_clinic_personas_created_by` (created_by)
- `idx_clinic_personas_documento_numero` (clinic_id, documento_numero)
- `idx_clinic_personas_nombre` (clinic_id, apellido, nombre)
- `uq_clinic_personas_clinic_id_id` UNIQUE (clinic_id, id)
- `uq_clinic_personas_documento` UNIQUE (clinic_id, documento_tipo, documento_numero)

**CHECK:**

- `chk_clinic_personas_documento_par`: `(((documento_tipo is null) and (documento_numero is null)) or ((documento_tipo is not null) and (documento_numero is not null)))`
- `chk_clinic_personas_documento_tipo`: `((documento_tipo is null) or (documento_tipo in (_utf8mb4\'ci\',_utf8mb4\'pasaporte\',_utf8mb4\'extranjero\',_utf8mb4\'otro\')))`
- `chk_clinic_personas_nombre`: `((char_length(trim(nombre)) > 0) and (char_length(trim(apellido)) > 0))`
- `chk_clinic_personas_status`: `(status in (_utf8mb4\'active\',_utf8mb4\'inactive\'))`

### pacientes

Rol paciente de una persona de la clínica (1:0..1): número de ficha y responsable legal opcional de la misma clínica.

- **Multitenancy:** Por clínica · **Clasificación:** por clínica · **Engine/collation:** InnoDB / utf8mb4_unicode_ci
- **Clave primaria:** (id)
- **Entidad:** `Paciente` (src/clinica/entities/paciente.entity.ts) · **Migración:** `ClinicPersonasPatientsProfessionals1800000000009`
- **Módulo Nest:** `src/clinica/clinica.module.ts` · **Servicios:** `src/clinica/appointments.service.ts`, `src/clinica/clinical-records.service.ts`, `src/clinica/odontogram.service.ts`, `src/clinica/patients.service.ts`, `src/clinica/personas.service.ts`, `src/clinica/treatments.service.ts`
- **DDL:** [ddl/pacientes.ddl](ddl/pacientes.ddl)

| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |
|---|---|---|---|---|---|---|
| `id` | int unsigned | no |  | auto_increment | PK UK |  |
| `clinic_id` | int unsigned | no |  |  | FK UK | `clinics.id`, `clinic_personas.clinic_id`, `clinic_personas.clinic_id` |
| `persona_id` | int unsigned | no |  |  | FK UK | `clinic_personas.id` |
| `numero_ficha` | int unsigned | no |  |  | UK |  |
| `status` | varchar(20) | no |  |  |  |  |
| `responsable_persona_id` | int unsigned | sí |  |  | FK | `clinic_personas.id` |
| `responsable_relacion` | varchar(40) | sí |  |  |  |  |
| `created_by` | int unsigned | no |  |  | FK | `usuarios.id` |
| `created_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) |  |  |  |
| `updated_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) | on update CURRENT_TIMESTAMP(6) |  |  |

**Referencia a:**

- `fk_pacientes_clinic_id`: (clinic_id) → [clinics](#clinics)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Ancla al tenant (clinics)
- `fk_pacientes_created_by`: (created_by) → [usuarios](#usuarios)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Referencia a tabla compartida
- `fk_pacientes_persona`: (clinic_id, persona_id) → [clinic_personas](#clinic_personas)(clinic_id, id) · 1:1, obligatoria · ON DELETE RESTRICT · FK compuesta con clinic_id: la base garantiza la misma clínica
- `fk_pacientes_responsable`: (clinic_id, responsable_persona_id) → [clinic_personas](#clinic_personas)(clinic_id, id) · 1:N, opcional · ON DELETE RESTRICT · FK compuesta con clinic_id: la base garantiza la misma clínica

**Referenciada por:**

- [consultas](#consultas).(clinic_id, paciente_id) — `fk_consultas_paciente` (1:N)
- [diagnosticos](#diagnosticos).(clinic_id, paciente_id) — `fk_diagnosticos_paciente` (1:N)
- [odontograma_registros](#odontograma_registros).(clinic_id, paciente_id) — `fk_odontograma_registros_paciente` (1:N)
- [odontogramas](#odontogramas).(clinic_id, paciente_id) — `fk_odontogramas_paciente` (1:1)
- [paciente_antecedentes](#paciente_antecedentes).(clinic_id, paciente_id) — `fk_paciente_antecedentes_paciente` (1:1)
- [planes_tratamiento](#planes_tratamiento).(clinic_id, paciente_id) — `fk_planes_tratamiento_paciente` (1:N)
- [turnos](#turnos).(clinic_id, paciente_id) — `fk_turnos_paciente` (1:N)

**Índices:**

- `fk_pacientes_created_by` (created_by)
- `idx_pacientes_responsable` (clinic_id, responsable_persona_id)
- `uq_pacientes_clinic_ficha` UNIQUE (clinic_id, numero_ficha)
- `uq_pacientes_clinic_id_id` UNIQUE (clinic_id, id)
- `uq_pacientes_clinic_persona` UNIQUE (clinic_id, persona_id)

**CHECK:**

- `chk_pacientes_ficha`: `(numero_ficha >= 1)`
- `chk_pacientes_responsable_distinto`: `((responsable_persona_id is null) or (responsable_persona_id <> persona_id))`
- `chk_pacientes_responsable_relacion`: `(((responsable_persona_id is null) and (responsable_relacion is null)) or ((responsable_persona_id is not null) and (responsable_relacion is not null)))`
- `chk_pacientes_status`: `(status in (_utf8mb4\'active\',_utf8mb4\'inactive\'))`

### profesionales

Rol profesional de una persona de la clínica (1:0..1): matrícula, especialidad y membresía opcional para acceder.

- **Multitenancy:** Por clínica · **Clasificación:** por clínica · **Engine/collation:** InnoDB / utf8mb4_unicode_ci
- **Clave primaria:** (id)
- **Entidad:** `Profesional` (src/clinica/entities/profesional.entity.ts) · **Migración:** `ClinicPersonasPatientsProfessionals1800000000009`
- **Módulo Nest:** `src/clinica/clinica.module.ts` · **Servicios:** `src/clinica/appointments.service.ts`, `src/clinica/clinical-records.service.ts`, `src/clinica/odontogram.service.ts`, `src/clinica/personas.service.ts`, `src/clinica/professionals.service.ts`, `src/clinica/schedule.service.ts`, `src/clinica/treatments.service.ts`
- **DDL:** [ddl/profesionales.ddl](ddl/profesionales.ddl)

| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |
|---|---|---|---|---|---|---|
| `id` | int unsigned | no |  | auto_increment | PK UK |  |
| `clinic_id` | int unsigned | no |  |  | FK UK | `clinics.id`, `clinic_memberships.clinic_id`, `clinic_personas.clinic_id` |
| `persona_id` | int unsigned | no |  |  | FK UK | `clinic_personas.id` |
| `matricula` | varchar(50) | sí |  |  | UK |  |
| `especialidad` | varchar(60) | no |  |  |  |  |
| `membership_id` | int unsigned | sí |  |  | FK UK | `clinic_memberships.id` |
| `status` | varchar(20) | no |  |  |  |  |
| `created_by` | int unsigned | no |  |  | FK | `usuarios.id` |
| `created_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) |  |  |  |
| `updated_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) | on update CURRENT_TIMESTAMP(6) |  |  |

**Referencia a:**

- `fk_profesionales_clinic_id`: (clinic_id) → [clinics](#clinics)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Ancla al tenant (clinics)
- `fk_profesionales_created_by`: (created_by) → [usuarios](#usuarios)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Referencia a tabla compartida
- `fk_profesionales_membership`: (clinic_id, membership_id) → [clinic_memberships](#clinic_memberships)(clinic_id, id) · 1:1, opcional · ON DELETE RESTRICT · FK compuesta con clinic_id: la base garantiza la misma clínica
- `fk_profesionales_persona`: (clinic_id, persona_id) → [clinic_personas](#clinic_personas)(clinic_id, id) · 1:1, obligatoria · ON DELETE RESTRICT · FK compuesta con clinic_id: la base garantiza la misma clínica

**Referenciada por:**

- [consultas](#consultas).(clinic_id, profesional_id) — `fk_consultas_profesional` (1:N)
- [diagnosticos](#diagnosticos).(clinic_id, profesional_id) — `fk_diagnosticos_profesional` (1:N)
- [odontograma_registros](#odontograma_registros).(clinic_id, profesional_id) — `fk_odontograma_registros_profesional` (1:N)
- [plan_items](#plan_items).(clinic_id, profesional_id) — `fk_plan_items_profesional` (1:N)
- [planes_tratamiento](#planes_tratamiento).(clinic_id, profesional_id) — `fk_planes_tratamiento_profesional` (1:N)
- [profesional_horarios](#profesional_horarios).(clinic_id, profesional_id) — `fk_profesional_horarios_profesional` (1:N)
- [turnos](#turnos).(clinic_id, profesional_id) — `fk_turnos_profesional` (1:N)

**Índices:**

- `fk_profesionales_created_by` (created_by)
- `uq_profesionales_clinic_id_id` UNIQUE (clinic_id, id)
- `uq_profesionales_clinic_matricula` UNIQUE (clinic_id, matricula)
- `uq_profesionales_clinic_membership` UNIQUE (clinic_id, membership_id)
- `uq_profesionales_clinic_persona` UNIQUE (clinic_id, persona_id)

**CHECK:**

- `chk_profesionales_especialidad`: `(char_length(trim(especialidad)) > 0)`
- `chk_profesionales_status`: `(status in (_utf8mb4\'active\',_utf8mb4\'inactive\'))`

## Agenda

Turnos, horarios semanales por profesional y configuración de agenda por clínica.

Módulos responsables: `src/clinica`. Diagrama: [der/agenda.mmd](der/agenda.mmd).

### clinic_agenda_settings

Configuración de agenda de la clínica (una fila por clínica): duración por defecto, paso de grilla y desplazamiento UTC fijo.

- **Multitenancy:** Por clínica · **Clasificación:** por clínica · **Engine/collation:** InnoDB / utf8mb4_unicode_ci
- **Clave primaria:** (clinic_id)
- **Entidad:** `ClinicAgendaSettings` (src/clinica/entities/clinic-agenda-settings.entity.ts) · **Migración:** `AgendaSchedules1800000000011`
- **Módulo Nest:** `src/clinica/clinica.module.ts` · **Servicios:** `src/clinica/schedule.service.ts`
- **DDL:** [ddl/clinic_agenda_settings.ddl](ddl/clinic_agenda_settings.ddl)

| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |
|---|---|---|---|---|---|---|
| `clinic_id` | int unsigned | no |  |  | PK FK | `clinics.id` |
| `default_duration_min` | smallint unsigned | no |  |  |  |  |
| `slot_step_min` | smallint unsigned | no |  |  |  |  |
| `utc_offset_min` | smallint | no |  |  |  |  |
| `updated_by` | int unsigned | sí |  |  | FK | `usuarios.id` |
| `created_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) |  |  |  |
| `updated_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) | on update CURRENT_TIMESTAMP(6) |  |  |

**Referencia a:**

- `fk_clinic_agenda_settings_clinic_id`: (clinic_id) → [clinics](#clinics)(id) · 1:1, obligatoria · ON DELETE RESTRICT · Ancla al tenant (clinics)
- `fk_clinic_agenda_settings_updated_by`: (updated_by) → [usuarios](#usuarios)(id) · 1:N, opcional · ON DELETE RESTRICT · Referencia a tabla compartida

**Índices:**

- `fk_clinic_agenda_settings_updated_by` (updated_by)

**CHECK:**

- `chk_clinic_agenda_settings_duration`: `(default_duration_min between 5 and 480)`
- `chk_clinic_agenda_settings_offset`: `(utc_offset_min between -(720) and 840)`
- `chk_clinic_agenda_settings_step`: `(slot_step_min in (5,10,15,20,30,60))`

### profesional_horarios

Bloques semanales de atención por profesional (día ISO y hora local de la clínica).

- **Multitenancy:** Por clínica · **Clasificación:** por clínica · **Engine/collation:** InnoDB / utf8mb4_unicode_ci
- **Clave primaria:** (id)
- **Entidad:** `ProfesionalHorario` (src/clinica/entities/profesional-horario.entity.ts) · **Migración:** `AgendaSchedules1800000000011`
- **Módulo Nest:** `src/clinica/clinica.module.ts` · **Servicios:** `src/clinica/schedule.service.ts`
- **DDL:** [ddl/profesional_horarios.ddl](ddl/profesional_horarios.ddl)

| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |
|---|---|---|---|---|---|---|
| `id` | int unsigned | no |  | auto_increment | PK UK |  |
| `clinic_id` | int unsigned | no |  |  | FK UK | `clinics.id`, `profesionales.clinic_id` |
| `profesional_id` | int unsigned | no |  |  | FK | `profesionales.id` |
| `dia_semana` | tinyint unsigned | no |  |  |  |  |
| `hora_inicio` | time | no |  |  |  |  |
| `hora_fin` | time | no |  |  |  |  |
| `created_by` | int unsigned | no |  |  | FK | `usuarios.id` |
| `created_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) |  |  |  |
| `updated_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) | on update CURRENT_TIMESTAMP(6) |  |  |

**Referencia a:**

- `fk_profesional_horarios_clinic_id`: (clinic_id) → [clinics](#clinics)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Ancla al tenant (clinics)
- `fk_profesional_horarios_created_by`: (created_by) → [usuarios](#usuarios)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Referencia a tabla compartida
- `fk_profesional_horarios_profesional`: (clinic_id, profesional_id) → [profesionales](#profesionales)(clinic_id, id) · 1:N, obligatoria · ON DELETE RESTRICT · FK compuesta con clinic_id: la base garantiza la misma clínica

**Índices:**

- `fk_profesional_horarios_created_by` (created_by)
- `idx_profesional_horarios_profesional_dia` (clinic_id, profesional_id, dia_semana)
- `uq_profesional_horarios_clinic_id_id` UNIQUE (clinic_id, id)

**CHECK:**

- `chk_profesional_horarios_dia`: `(dia_semana between 1 and 7)`
- `chk_profesional_horarios_intervalo`: `(hora_fin > hora_inicio)`

### turnos

Turno de un paciente con un profesional de la misma clínica, en UTC. La no superposición la garantiza el servicio con bloqueos.

- **Multitenancy:** Por clínica · **Clasificación:** por clínica · **Engine/collation:** InnoDB / utf8mb4_unicode_ci
- **Clave primaria:** (id)
- **Entidad:** `Turno` (src/clinica/entities/turno.entity.ts) · **Migración:** `Appointments1800000000010`
- **Módulo Nest:** `src/clinica/clinica.module.ts` · **Servicios:** `src/clinica/appointments.service.ts`, `src/clinica/clinical-records.service.ts`, `src/clinica/schedule.service.ts`, `src/clinica/treatments.service.ts`
- **DDL:** [ddl/turnos.ddl](ddl/turnos.ddl)

| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |
|---|---|---|---|---|---|---|
| `id` | int unsigned | no |  | auto_increment | PK UK |  |
| `clinic_id` | int unsigned | no |  |  | FK UK | `clinics.id`, `pacientes.clinic_id`, `profesionales.clinic_id` |
| `paciente_id` | int unsigned | no |  |  | FK | `pacientes.id` |
| `profesional_id` | int unsigned | no |  |  | FK | `profesionales.id` |
| `starts_at` | datetime(6) | no |  |  |  |  |
| `ends_at` | datetime(6) | no |  |  |  |  |
| `status` | varchar(20) | no |  |  |  |  |
| `motivo` | varchar(200) | sí |  |  |  |  |
| `cancel_reason` | varchar(200) | sí |  |  |  |  |
| `cancelled_at` | datetime(6) | sí |  |  |  |  |
| `created_by` | int unsigned | no |  |  | FK | `usuarios.id` |
| `updated_by` | int unsigned | sí |  |  | FK | `usuarios.id` |
| `created_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) |  |  |  |
| `updated_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) | on update CURRENT_TIMESTAMP(6) |  |  |

**Referencia a:**

- `fk_turnos_clinic_id`: (clinic_id) → [clinics](#clinics)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Ancla al tenant (clinics)
- `fk_turnos_created_by`: (created_by) → [usuarios](#usuarios)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Referencia a tabla compartida
- `fk_turnos_paciente`: (clinic_id, paciente_id) → [pacientes](#pacientes)(clinic_id, id) · 1:N, obligatoria · ON DELETE RESTRICT · FK compuesta con clinic_id: la base garantiza la misma clínica
- `fk_turnos_profesional`: (clinic_id, profesional_id) → [profesionales](#profesionales)(clinic_id, id) · 1:N, obligatoria · ON DELETE RESTRICT · FK compuesta con clinic_id: la base garantiza la misma clínica
- `fk_turnos_updated_by`: (updated_by) → [usuarios](#usuarios)(id) · 1:N, opcional · ON DELETE RESTRICT · Referencia a tabla compartida

**Referenciada por:**

- [consultas](#consultas).(clinic_id, turno_id) — `fk_consultas_turno` (1:1)
- [plan_items](#plan_items).(clinic_id, turno_id) — `fk_plan_items_turno` (1:N)

**Índices:**

- `fk_turnos_created_by` (created_by)
- `fk_turnos_updated_by` (updated_by)
- `idx_turnos_inicio` (clinic_id, starts_at)
- `idx_turnos_paciente_inicio` (clinic_id, paciente_id, starts_at)
- `idx_turnos_profesional_inicio` (clinic_id, profesional_id, starts_at)
- `uq_turnos_clinic_id_id` UNIQUE (clinic_id, id)

**CHECK:**

- `chk_turnos_cancelacion`: `(((status = _utf8mb4\'cancelled\') and (cancelled_at is not null)) or ((status <> _utf8mb4\'cancelled\') and (cancelled_at is null)))`
- `chk_turnos_intervalo`: `(ends_at > starts_at)`
- `chk_turnos_status`: `(status in (_utf8mb4\'scheduled\',_utf8mb4\'confirmed\',_utf8mb4\'cancelled\',_utf8mb4\'attended\',_utf8mb4\'no_show\'))`

## Ficha clínica

Antecedentes médicos del paciente y consultas odontológicas (datos clínicos N5).

Módulos responsables: `src/clinica`. Diagrama: [der/ficha.mmd](der/ficha.mmd).

### consultas

Consulta odontológica: paciente, profesional y turno opcional de la misma clínica. Sin borrado físico (anulación con motivo).

- **Multitenancy:** Por clínica · **Clasificación:** por clínica · **Engine/collation:** InnoDB / utf8mb4_unicode_ci
- **Clave primaria:** (id)
- **Entidad:** `Consulta` (src/clinica/entities/consulta.entity.ts) · **Migración:** `ClinicalRecords1800000000012`
- **Módulo Nest:** `src/clinica/clinica.module.ts` · **Servicios:** `src/clinica/clinical-records.service.ts`, `src/clinica/odontogram.service.ts`, `src/clinica/treatments.service.ts`
- **DDL:** [ddl/consultas.ddl](ddl/consultas.ddl)

| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |
|---|---|---|---|---|---|---|
| `id` | int unsigned | no |  | auto_increment | PK UK |  |
| `clinic_id` | int unsigned | no |  |  | FK UK | `clinics.id`, `pacientes.clinic_id`, `profesionales.clinic_id`, `turnos.clinic_id` |
| `paciente_id` | int unsigned | no |  |  | FK | `pacientes.id` |
| `profesional_id` | int unsigned | no |  |  | FK | `profesionales.id` |
| `turno_id` | int unsigned | sí |  |  | FK UK | `turnos.id` |
| `fecha_atencion` | datetime(6) | no |  |  |  |  |
| `motivo` | varchar(300) | no |  |  |  |  |
| `evolucion` | text | sí |  |  |  |  |
| `observaciones` | text | sí |  |  |  |  |
| `status` | varchar(20) | no |  |  |  |  |
| `completed_at` | datetime(6) | sí |  |  |  |  |
| `voided_at` | datetime(6) | sí |  |  |  |  |
| `void_reason` | varchar(300) | sí |  |  |  |  |
| `created_by` | int unsigned | no |  |  | FK | `usuarios.id` |
| `updated_by` | int unsigned | sí |  |  | FK | `usuarios.id` |
| `created_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) |  |  |  |
| `updated_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) | on update CURRENT_TIMESTAMP(6) |  |  |

**Referencia a:**

- `fk_consultas_clinic_id`: (clinic_id) → [clinics](#clinics)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Ancla al tenant (clinics)
- `fk_consultas_created_by`: (created_by) → [usuarios](#usuarios)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Referencia a tabla compartida
- `fk_consultas_paciente`: (clinic_id, paciente_id) → [pacientes](#pacientes)(clinic_id, id) · 1:N, obligatoria · ON DELETE RESTRICT · FK compuesta con clinic_id: la base garantiza la misma clínica
- `fk_consultas_profesional`: (clinic_id, profesional_id) → [profesionales](#profesionales)(clinic_id, id) · 1:N, obligatoria · ON DELETE RESTRICT · FK compuesta con clinic_id: la base garantiza la misma clínica
- `fk_consultas_turno`: (clinic_id, turno_id) → [turnos](#turnos)(clinic_id, id) · 1:1, opcional · ON DELETE RESTRICT · FK compuesta con clinic_id: la base garantiza la misma clínica
- `fk_consultas_updated_by`: (updated_by) → [usuarios](#usuarios)(id) · 1:N, opcional · ON DELETE RESTRICT · Referencia a tabla compartida

**Referenciada por:**

- [diagnosticos](#diagnosticos).(clinic_id, consulta_id) — `fk_diagnosticos_consulta` (1:N)
- [odontograma_registros](#odontograma_registros).(clinic_id, consulta_id) — `fk_odontograma_registros_consulta` (1:N)
- [plan_items](#plan_items).(clinic_id, consulta_id) — `fk_plan_items_consulta` (1:N)

**Índices:**

- `fk_consultas_created_by` (created_by)
- `fk_consultas_updated_by` (updated_by)
- `idx_consultas_paciente_fecha` (clinic_id, paciente_id, fecha_atencion)
- `idx_consultas_profesional_fecha` (clinic_id, profesional_id, fecha_atencion)
- `uq_consultas_clinic_id_id` UNIQUE (clinic_id, id)
- `uq_consultas_turno` UNIQUE (clinic_id, turno_id)

**CHECK:**

- `chk_consultas_estado_fechas`: `(((status = _utf8mb4\'in_progress\') and (completed_at is null) and (voided_at is null)) or ((status = _utf8mb4\'completed\') and (completed_at is not null) and (voided_at is null)) or ((status = _utf8mb4\'voided\') and (voided_at is not null) and (void_reason is not null)))`
- `chk_consultas_motivo`: `(char_length(trim(motivo)) > 0)`
- `chk_consultas_status`: `(status in (_utf8mb4\'in_progress\',_utf8mb4\'completed\',_utf8mb4\'voided\'))`

### paciente_antecedentes

Antecedentes médicos relevantes del paciente (uno por paciente): condiciones de catálogo en JSON, alergias, medicación.

- **Multitenancy:** Por clínica · **Clasificación:** por clínica · **Engine/collation:** InnoDB / utf8mb4_unicode_ci
- **Clave primaria:** (id)
- **Entidad:** `PacienteAntecedentes` (src/clinica/entities/paciente-antecedentes.entity.ts) · **Migración:** `ClinicalRecords1800000000012`
- **Módulo Nest:** `src/clinica/clinica.module.ts` · **Servicios:** `src/clinica/clinical-records.service.ts`
- **DDL:** [ddl/paciente_antecedentes.ddl](ddl/paciente_antecedentes.ddl)

| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |
|---|---|---|---|---|---|---|
| `id` | int unsigned | no |  | auto_increment | PK UK |  |
| `clinic_id` | int unsigned | no |  |  | FK UK | `clinics.id`, `pacientes.clinic_id` |
| `paciente_id` | int unsigned | no |  |  | FK UK | `pacientes.id` |
| `condiciones` | json | no |  |  |  |  |
| `alergias` | text | sí |  |  |  |  |
| `medicacion` | text | sí |  |  |  |  |
| `otros` | text | sí |  |  |  |  |
| `updated_by` | int unsigned | no |  |  | FK | `usuarios.id` |
| `created_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) |  |  |  |
| `updated_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) | on update CURRENT_TIMESTAMP(6) |  |  |

**Referencia a:**

- `fk_paciente_antecedentes_clinic_id`: (clinic_id) → [clinics](#clinics)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Ancla al tenant (clinics)
- `fk_paciente_antecedentes_paciente`: (clinic_id, paciente_id) → [pacientes](#pacientes)(clinic_id, id) · 1:1, obligatoria · ON DELETE RESTRICT · FK compuesta con clinic_id: la base garantiza la misma clínica
- `fk_paciente_antecedentes_updated_by`: (updated_by) → [usuarios](#usuarios)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Referencia a tabla compartida

**Índices:**

- `fk_paciente_antecedentes_updated_by` (updated_by)
- `uq_paciente_antecedentes_clinic_id_id` UNIQUE (clinic_id, id)
- `uq_paciente_antecedentes_paciente` UNIQUE (clinic_id, paciente_id)

**CHECK:**

- `chk_paciente_antecedentes_condiciones`: `(json_valid(condiciones) and (json_type(condiciones) = _utf8mb4\'ARRAY\'))`

## Odontograma

Odontograma FDI por paciente con historial append-only y catálogo global de hallazgos.

Módulos responsables: `src/clinica`. Diagrama: [der/odontograma.mmd](der/odontograma.mmd).

### dental_finding_types

Catálogo global de hallazgos del odontograma (alcance pieza/superficie, categoría, color, ausencia).

- **Multitenancy:** Compartida · **Clasificación:** catálogo global · **Engine/collation:** InnoDB / utf8mb4_unicode_ci
- **Clave primaria:** (id)
- **Entidad:** `DentalFindingType` (src/clinica/entities/dental-finding-type.entity.ts) · **Migración:** `Odontogram1800000000013`
- **Módulo Nest:** `src/clinica/clinica.module.ts` · **Servicios:** `src/clinica/clinic-procedures.service.ts`, `src/clinica/odontogram.service.ts`, `src/clinica/platform-clinical-catalogs.service.ts`, `src/clinica/treatments.service.ts`
- **DDL:** [ddl/dental_finding_types.ddl](ddl/dental_finding_types.ddl)

| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |
|---|---|---|---|---|---|---|
| `id` | int unsigned | no |  | auto_increment | PK |  |
| `code` | varchar(40) | no |  |  | UK |  |
| `name` | varchar(100) | no |  |  |  |  |
| `applies_to` | varchar(10) | no |  |  |  |  |
| `category` | varchar(20) | no |  |  |  |  |
| `color` | char(7) | no |  |  |  |  |
| `is_absence` | tinyint(1) | no | 0 |  |  |  |
| `active` | tinyint(1) | no | 1 |  |  |  |
| `sort_order` | smallint unsigned | no | 100 |  |  |  |
| `created_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) |  |  |  |
| `updated_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) | on update CURRENT_TIMESTAMP(6) |  |  |

**Referenciada por:**

- [odontograma_registros](#odontograma_registros).(finding_type_id) — `fk_odontograma_registros_finding` (1:N)
- [procedure_catalog](#procedure_catalog).(result_finding_type_id) — `fk_procedure_catalog_result_finding` (1:N)

**Índices:**

- `uq_dental_finding_types_code` UNIQUE (code)

**CHECK:**

- `chk_dental_finding_types_applies`: `(applies_to in (_utf8mb4\'tooth\',_utf8mb4\'surface\',_utf8mb4\'both\'))`
- `chk_dental_finding_types_category`: `(category in (_utf8mb4\'condition\',_utf8mb4\'restoration\',_utf8mb4\'absence\',_utf8mb4\'prosthesis\',_utf8mb4\'other\'))`
- `chk_dental_finding_types_color`: `regexp_like(color,_utf8mb4\'^#[0-9A-Fa-f]{6}$\')`

### odontograma_registros

Historial append-only por pieza FDI y superficie. Un hallazgo deja de estar vigente como superseded o corrected.

- **Multitenancy:** Por clínica · **Clasificación:** por clínica · **Engine/collation:** InnoDB / utf8mb4_unicode_ci
- **Clave primaria:** (id)
- **Entidad:** `OdontogramaRegistro` (src/clinica/entities/odontograma-registro.entity.ts) · **Migración:** `Odontogram1800000000013`
- **Módulo Nest:** `src/clinica/clinica.module.ts` · **Servicios:** `src/clinica/odontogram.service.ts`, `src/clinica/treatments.service.ts`
- **DDL:** [ddl/odontograma_registros.ddl](ddl/odontograma_registros.ddl)

| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |
|---|---|---|---|---|---|---|
| `id` | int unsigned | no |  | auto_increment | PK UK |  |
| `clinic_id` | int unsigned | no |  |  | FK UK | `clinics.id`, `consultas.clinic_id`, `pacientes.clinic_id`, `profesionales.clinic_id`, `odontograma_registros.clinic_id` |
| `paciente_id` | int unsigned | no |  |  | FK | `pacientes.id` |
| `pieza` | tinyint unsigned | no |  |  |  |  |
| `superficie` | char(1) | sí |  |  |  |  |
| `finding_type_id` | int unsigned | no |  |  | FK | `dental_finding_types.id` |
| `estado` | varchar(12) | no |  |  |  |  |
| `nota` | varchar(500) | sí |  |  |  |  |
| `profesional_id` | int unsigned | no |  |  | FK | `profesionales.id` |
| `consulta_id` | int unsigned | sí |  |  | FK | `consultas.id` |
| `registrado_at` | datetime(6) | no |  |  |  |  |
| `superseded_by_id` | int unsigned | sí |  |  | FK | `odontograma_registros.id` |
| `cerrado_at` | datetime(6) | sí |  |  |  |  |
| `cerrado_by` | int unsigned | sí |  |  | FK | `usuarios.id` |
| `motivo_cierre` | varchar(300) | sí |  |  |  |  |
| `created_by` | int unsigned | no |  |  | FK | `usuarios.id` |
| `created_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) |  |  |  |

**Referencia a:**

- `fk_odontograma_registros_cerrado_by`: (cerrado_by) → [usuarios](#usuarios)(id) · 1:N, opcional · ON DELETE RESTRICT · Referencia a tabla compartida
- `fk_odontograma_registros_clinic_id`: (clinic_id) → [clinics](#clinics)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Ancla al tenant (clinics)
- `fk_odontograma_registros_consulta`: (clinic_id, consulta_id) → [consultas](#consultas)(clinic_id, id) · 1:N, opcional · ON DELETE RESTRICT · FK compuesta con clinic_id: la base garantiza la misma clínica
- `fk_odontograma_registros_created_by`: (created_by) → [usuarios](#usuarios)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Referencia a tabla compartida
- `fk_odontograma_registros_finding`: (finding_type_id) → [dental_finding_types](#dental_finding_types)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Referencia a tabla compartida
- `fk_odontograma_registros_paciente`: (clinic_id, paciente_id) → [pacientes](#pacientes)(clinic_id, id) · 1:N, obligatoria · ON DELETE RESTRICT · FK compuesta con clinic_id: la base garantiza la misma clínica
- `fk_odontograma_registros_profesional`: (clinic_id, profesional_id) → [profesionales](#profesionales)(clinic_id, id) · 1:N, obligatoria · ON DELETE RESTRICT · FK compuesta con clinic_id: la base garantiza la misma clínica
- `fk_odontograma_registros_superseded`: (clinic_id, superseded_by_id) → [odontograma_registros](#odontograma_registros)(clinic_id, id) · 1:N, opcional · ON DELETE RESTRICT · FK compuesta con clinic_id: la base garantiza la misma clínica

**Referenciada por:**

- [diagnosticos](#diagnosticos).(clinic_id, odontograma_registro_id) — `fk_diagnosticos_registro` (1:N)
- [plan_items](#plan_items).(clinic_id, odontograma_registro_id) — `fk_plan_items_registro` (1:N)

**Índices:**

- `fk_odontograma_registros_cerrado_by` (cerrado_by)
- `fk_odontograma_registros_consulta` (clinic_id, consulta_id)
- `fk_odontograma_registros_created_by` (created_by)
- `fk_odontograma_registros_profesional` (clinic_id, profesional_id)
- `fk_odontograma_registros_superseded` (clinic_id, superseded_by_id)
- `idx_odontograma_registros_finding` (finding_type_id)
- `idx_odontograma_registros_paciente_pieza` (clinic_id, paciente_id, pieza, estado)
- `uq_odontograma_registros_clinic_id_id` UNIQUE (clinic_id, id)

**CHECK:**

- `chk_odontograma_registros_cierre`: `(((estado = _utf8mb4\'active\') and (cerrado_at is null) and (superseded_by_id is null)) or ((estado = _utf8mb4\'superseded\') and (cerrado_at is not null)) or ((estado = _utf8mb4\'corrected\') and (cerrado_at is not null) and (motivo_cierre is not null)))`
- `chk_odontograma_registros_estado`: `(estado in (_utf8mb4\'active\',_utf8mb4\'superseded\',_utf8mb4\'corrected\'))`
- `chk_odontograma_registros_pieza`: `((((pieza DIV 10) between 1 and 4) and ((pieza % 10) between 1 and 8)) or (((pieza DIV 10) between 5 and 8) and ((pieza % 10) between 1 and 5)))`
- `chk_odontograma_registros_superficie`: `((superficie is null) or (superficie in (_utf8mb4\'O\',_utf8mb4\'M\',_utf8mb4\'D\',_utf8mb4\'V\',_utf8mb4\'L\')))`

### odontogramas

Odontograma del paciente (uno por paciente) con tipo de dentición. Ancla de bloqueo de cada transacción.

- **Multitenancy:** Por clínica · **Clasificación:** por clínica · **Engine/collation:** InnoDB / utf8mb4_unicode_ci
- **Clave primaria:** (id)
- **Entidad:** `Odontograma` (src/clinica/entities/odontograma.entity.ts) · **Migración:** `Odontogram1800000000013`
- **Módulo Nest:** `src/clinica/clinica.module.ts` · **Servicios:** `src/clinica/odontogram.service.ts`
- **DDL:** [ddl/odontogramas.ddl](ddl/odontogramas.ddl)

| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |
|---|---|---|---|---|---|---|
| `id` | int unsigned | no |  | auto_increment | PK UK |  |
| `clinic_id` | int unsigned | no |  |  | FK UK | `clinics.id`, `pacientes.clinic_id` |
| `paciente_id` | int unsigned | no |  |  | FK UK | `pacientes.id` |
| `denticion` | varchar(12) | no |  |  |  |  |
| `updated_by` | int unsigned | no |  |  | FK | `usuarios.id` |
| `created_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) |  |  |  |
| `updated_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) | on update CURRENT_TIMESTAMP(6) |  |  |

**Referencia a:**

- `fk_odontogramas_clinic_id`: (clinic_id) → [clinics](#clinics)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Ancla al tenant (clinics)
- `fk_odontogramas_paciente`: (clinic_id, paciente_id) → [pacientes](#pacientes)(clinic_id, id) · 1:1, obligatoria · ON DELETE RESTRICT · FK compuesta con clinic_id: la base garantiza la misma clínica
- `fk_odontogramas_updated_by`: (updated_by) → [usuarios](#usuarios)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Referencia a tabla compartida

**Índices:**

- `fk_odontogramas_updated_by` (updated_by)
- `uq_odontogramas_clinic_id_id` UNIQUE (clinic_id, id)
- `uq_odontogramas_paciente` UNIQUE (clinic_id, paciente_id)

**CHECK:**

- `chk_odontogramas_denticion`: `(denticion in (_utf8mb4\'permanente\',_utf8mb4\'temporal\',_utf8mb4\'mixta\'))`

## Diagnósticos, planes y presupuestos

Diagnósticos, planes de tratamiento con presupuesto en PYG, ítems de procedimiento, versiones inmutables y catálogo global de procedimientos. No es facturación.

Módulos responsables: `src/clinica`. Diagrama: [der/tratamientos.mmd](der/tratamientos.mmd).

### diagnosticos

Diagnóstico del paciente, con pieza/superficie y hallazgo del odontograma opcionales.

- **Multitenancy:** Por clínica · **Clasificación:** por clínica · **Engine/collation:** InnoDB / utf8mb4_unicode_ci
- **Clave primaria:** (id)
- **Entidad:** `Diagnostico` (src/clinica/entities/diagnostico.entity.ts) · **Migración:** `Treatments1800000000014`
- **Módulo Nest:** `src/clinica/clinica.module.ts` · **Servicios:** `src/clinica/treatments.service.ts`
- **DDL:** [ddl/diagnosticos.ddl](ddl/diagnosticos.ddl)

| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |
|---|---|---|---|---|---|---|
| `id` | int unsigned | no |  | auto_increment | PK UK |  |
| `clinic_id` | int unsigned | no |  |  | FK UK | `clinics.id`, `consultas.clinic_id`, `pacientes.clinic_id`, `profesionales.clinic_id`, `odontograma_registros.clinic_id` |
| `paciente_id` | int unsigned | no |  |  | FK | `pacientes.id` |
| `profesional_id` | int unsigned | no |  |  | FK | `profesionales.id` |
| `consulta_id` | int unsigned | sí |  |  | FK | `consultas.id` |
| `odontograma_registro_id` | int unsigned | sí |  |  | FK | `odontograma_registros.id` |
| `pieza` | tinyint unsigned | sí |  |  |  |  |
| `superficie` | char(1) | sí |  |  |  |  |
| `descripcion` | varchar(300) | no |  |  |  |  |
| `status` | varchar(10) | no |  |  |  |  |
| `status_reason` | varchar(300) | sí |  |  |  |  |
| `created_by` | int unsigned | no |  |  | FK | `usuarios.id` |
| `created_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) |  |  |  |
| `updated_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) | on update CURRENT_TIMESTAMP(6) |  |  |

**Referencia a:**

- `fk_diagnosticos_clinic_id`: (clinic_id) → [clinics](#clinics)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Ancla al tenant (clinics)
- `fk_diagnosticos_consulta`: (clinic_id, consulta_id) → [consultas](#consultas)(clinic_id, id) · 1:N, opcional · ON DELETE RESTRICT · FK compuesta con clinic_id: la base garantiza la misma clínica
- `fk_diagnosticos_created_by`: (created_by) → [usuarios](#usuarios)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Referencia a tabla compartida
- `fk_diagnosticos_paciente`: (clinic_id, paciente_id) → [pacientes](#pacientes)(clinic_id, id) · 1:N, obligatoria · ON DELETE RESTRICT · FK compuesta con clinic_id: la base garantiza la misma clínica
- `fk_diagnosticos_profesional`: (clinic_id, profesional_id) → [profesionales](#profesionales)(clinic_id, id) · 1:N, obligatoria · ON DELETE RESTRICT · FK compuesta con clinic_id: la base garantiza la misma clínica
- `fk_diagnosticos_registro`: (clinic_id, odontograma_registro_id) → [odontograma_registros](#odontograma_registros)(clinic_id, id) · 1:N, opcional · ON DELETE RESTRICT · FK compuesta con clinic_id: la base garantiza la misma clínica

**Referenciada por:**

- [plan_items](#plan_items).(clinic_id, diagnostico_id) — `fk_plan_items_diagnostico` (1:N)

**Índices:**

- `fk_diagnosticos_consulta` (clinic_id, consulta_id)
- `fk_diagnosticos_created_by` (created_by)
- `fk_diagnosticos_profesional` (clinic_id, profesional_id)
- `fk_diagnosticos_registro` (clinic_id, odontograma_registro_id)
- `idx_diagnosticos_paciente` (clinic_id, paciente_id, status)
- `uq_diagnosticos_clinic_id_id` UNIQUE (clinic_id, id)

**CHECK:**

- `chk_diagnosticos_descripcion`: `(char_length(trim(descripcion)) > 0)`
- `chk_diagnosticos_pieza`: `((pieza is null) or (((pieza DIV 10) between 1 and 4) and ((pieza % 10) between 1 and 8)) or (((pieza DIV 10) between 5 and 8) and ((pieza % 10) between 1 and 5)))`
- `chk_diagnosticos_status`: `(status in (_utf8mb4\'active\',_utf8mb4\'resolved\',_utf8mb4\'voided\'))`
- `chk_diagnosticos_superficie`: `((superficie is null) or ((pieza is not null) and (superficie in (_utf8mb4\'O\',_utf8mb4\'M\',_utf8mb4\'D\',_utf8mb4\'V\',_utf8mb4\'L\'))))`
- `chk_diagnosticos_voided`: `((status <> _utf8mb4\'voided\') or (status_reason is not null))`

### plan_items

Procedimiento del plan: etapa, orden, pieza/superficie, precio, estado, turno/consulta y registro de odontograma resultante.

- **Multitenancy:** Por clínica · **Clasificación:** por clínica · **Engine/collation:** InnoDB / utf8mb4_unicode_ci
- **Clave primaria:** (id)
- **Entidad:** `PlanItem` (src/clinica/entities/plan-item.entity.ts) · **Migración:** `Treatments1800000000014`
- **Módulo Nest:** `src/clinica/clinica.module.ts` · **Servicios:** `src/clinica/treatments.service.ts`
- **DDL:** [ddl/plan_items.ddl](ddl/plan_items.ddl)

| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |
|---|---|---|---|---|---|---|
| `id` | int unsigned | no |  | auto_increment | PK UK |  |
| `clinic_id` | int unsigned | no |  |  | FK UK | `clinics.id`, `consultas.clinic_id`, `diagnosticos.clinic_id`, `planes_tratamiento.clinic_id`, `profesionales.clinic_id`, `odontograma_registros.clinic_id`, `turnos.clinic_id` |
| `plan_id` | int unsigned | no |  |  | FK | `planes_tratamiento.id` |
| `procedure_id` | int unsigned | no |  |  | FK | `procedure_catalog.id` |
| `diagnostico_id` | int unsigned | sí |  |  | FK | `diagnosticos.id` |
| `etapa` | tinyint unsigned | no | 1 |  |  |  |
| `orden` | smallint unsigned | no | 1 |  |  |  |
| `pieza` | tinyint unsigned | sí |  |  |  |  |
| `superficie` | char(1) | sí |  |  |  |  |
| `precio_unitario` | bigint unsigned | no |  |  |  |  |
| `cantidad` | smallint unsigned | no | 1 |  |  |  |
| `subtotal` | bigint unsigned | no |  |  |  |  |
| `status` | varchar(12) | no |  |  |  |  |
| `fecha_prevista` | date | sí |  |  |  |  |
| `turno_id` | int unsigned | sí |  |  | FK | `turnos.id` |
| `consulta_id` | int unsigned | sí |  |  | FK | `consultas.id` |
| `profesional_id` | int unsigned | sí |  |  | FK | `profesionales.id` |
| `realizado_at` | datetime(6) | sí |  |  |  |  |
| `odontograma_registro_id` | int unsigned | sí |  |  | FK | `odontograma_registros.id` |
| `notas` | text | sí |  |  |  |  |
| `cancel_reason` | varchar(300) | sí |  |  |  |  |
| `created_by` | int unsigned | no |  |  | FK | `usuarios.id` |
| `updated_by` | int unsigned | sí |  |  | FK | `usuarios.id` |
| `created_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) |  |  |  |
| `updated_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) | on update CURRENT_TIMESTAMP(6) |  |  |

**Referencia a:**

- `fk_plan_items_clinic_id`: (clinic_id) → [clinics](#clinics)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Ancla al tenant (clinics)
- `fk_plan_items_consulta`: (clinic_id, consulta_id) → [consultas](#consultas)(clinic_id, id) · 1:N, opcional · ON DELETE RESTRICT · FK compuesta con clinic_id: la base garantiza la misma clínica
- `fk_plan_items_created_by`: (created_by) → [usuarios](#usuarios)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Referencia a tabla compartida
- `fk_plan_items_diagnostico`: (clinic_id, diagnostico_id) → [diagnosticos](#diagnosticos)(clinic_id, id) · 1:N, opcional · ON DELETE RESTRICT · FK compuesta con clinic_id: la base garantiza la misma clínica
- `fk_plan_items_plan`: (clinic_id, plan_id) → [planes_tratamiento](#planes_tratamiento)(clinic_id, id) · 1:N, obligatoria · ON DELETE RESTRICT · FK compuesta con clinic_id: la base garantiza la misma clínica
- `fk_plan_items_procedure`: (procedure_id) → [procedure_catalog](#procedure_catalog)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Referencia a tabla compartida
- `fk_plan_items_profesional`: (clinic_id, profesional_id) → [profesionales](#profesionales)(clinic_id, id) · 1:N, opcional · ON DELETE RESTRICT · FK compuesta con clinic_id: la base garantiza la misma clínica
- `fk_plan_items_registro`: (clinic_id, odontograma_registro_id) → [odontograma_registros](#odontograma_registros)(clinic_id, id) · 1:N, opcional · ON DELETE RESTRICT · FK compuesta con clinic_id: la base garantiza la misma clínica
- `fk_plan_items_turno`: (clinic_id, turno_id) → [turnos](#turnos)(clinic_id, id) · 1:N, opcional · ON DELETE RESTRICT · FK compuesta con clinic_id: la base garantiza la misma clínica
- `fk_plan_items_updated_by`: (updated_by) → [usuarios](#usuarios)(id) · 1:N, opcional · ON DELETE RESTRICT · Referencia a tabla compartida

**Índices:**

- `fk_plan_items_consulta` (clinic_id, consulta_id)
- `fk_plan_items_created_by` (created_by)
- `fk_plan_items_diagnostico` (clinic_id, diagnostico_id)
- `fk_plan_items_profesional` (clinic_id, profesional_id)
- `fk_plan_items_registro` (clinic_id, odontograma_registro_id)
- `fk_plan_items_turno` (clinic_id, turno_id)
- `fk_plan_items_updated_by` (updated_by)
- `idx_plan_items_plan` (clinic_id, plan_id, etapa, orden)
- `idx_plan_items_procedure` (procedure_id)
- `uq_plan_items_clinic_id_id` UNIQUE (clinic_id, id)

**CHECK:**

- `chk_plan_items_cancelado`: `((status <> _utf8mb4\'cancelled\') or (cancel_reason is not null))`
- `chk_plan_items_cantidad`: `(cantidad >= 1)`
- `chk_plan_items_pieza`: `((pieza is null) or (((pieza DIV 10) between 1 and 4) and ((pieza % 10) between 1 and 8)) or (((pieza DIV 10) between 5 and 8) and ((pieza % 10) between 1 and 5)))`
- `chk_plan_items_realizado`: `(((status = _utf8mb4\'done\') and (realizado_at is not null) and (profesional_id is not null)) or ((status <> _utf8mb4\'done\') and (realizado_at is null)))`
- `chk_plan_items_status`: `(status in (_utf8mb4\'pending\',_utf8mb4\'scheduled\',_utf8mb4\'in_progress\',_utf8mb4\'done\',_utf8mb4\'cancelled\'))`
- `chk_plan_items_subtotal`: `(subtotal = (precio_unitario * cantidad))`
- `chk_plan_items_superficie`: `((superficie is null) or ((pieza is not null) and (superficie in (_utf8mb4\'O\',_utf8mb4\'M\',_utf8mb4\'D\',_utf8mb4\'V\',_utf8mb4\'L\'))))`

### plan_versiones

Instantánea inmutable (JSON) del plan y su presupuesto en cada cambio importante.

- **Multitenancy:** Por clínica · **Clasificación:** por clínica · **Engine/collation:** InnoDB / utf8mb4_unicode_ci
- **Clave primaria:** (id)
- **Entidad:** `PlanVersion` (src/clinica/entities/plan-version.entity.ts) · **Migración:** `Treatments1800000000014`
- **Módulo Nest:** `src/clinica/clinica.module.ts` · **Servicios:** `src/clinica/treatments.service.ts`
- **DDL:** [ddl/plan_versiones.ddl](ddl/plan_versiones.ddl)

| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |
|---|---|---|---|---|---|---|
| `id` | int unsigned | no |  | auto_increment | PK UK |  |
| `clinic_id` | int unsigned | no |  |  | FK UK | `clinics.id`, `planes_tratamiento.clinic_id` |
| `plan_id` | int unsigned | no |  |  | FK UK | `planes_tratamiento.id` |
| `version` | int unsigned | no |  |  | UK |  |
| `evento` | varchar(20) | no |  |  |  |  |
| `motivo` | varchar(300) | sí |  |  |  |  |
| `snapshot` | json | no |  |  |  |  |
| `total` | bigint unsigned | no |  |  |  |  |
| `created_by` | int unsigned | no |  |  | FK | `usuarios.id` |
| `created_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) |  |  |  |

**Referencia a:**

- `fk_plan_versiones_clinic_id`: (clinic_id) → [clinics](#clinics)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Ancla al tenant (clinics)
- `fk_plan_versiones_created_by`: (created_by) → [usuarios](#usuarios)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Referencia a tabla compartida
- `fk_plan_versiones_plan`: (clinic_id, plan_id) → [planes_tratamiento](#planes_tratamiento)(clinic_id, id) · 1:N, obligatoria · ON DELETE RESTRICT · FK compuesta con clinic_id: la base garantiza la misma clínica

**Índices:**

- `fk_plan_versiones_created_by` (created_by)
- `uq_plan_versiones_clinic_id_id` UNIQUE (clinic_id, id)
- `uq_plan_versiones_plan_version` UNIQUE (clinic_id, plan_id, version)

**CHECK:**

- `chk_plan_versiones_evento`: `(evento in (_utf8mb4\'proposed\',_utf8mb4\'accepted\',_utf8mb4\'rejected\',_utf8mb4\'modified\',_utf8mb4\'cancelled\',_utf8mb4\'completed\'))`
- `chk_plan_versiones_snapshot`: `json_valid(snapshot)`

### planes_tratamiento

Plan de tratamiento y presupuesto en PYG (descuento con motivo, total) con estado y versión vigente.

- **Multitenancy:** Por clínica · **Clasificación:** por clínica · **Engine/collation:** InnoDB / utf8mb4_unicode_ci
- **Clave primaria:** (id)
- **Entidad:** `PlanTratamiento` (src/clinica/entities/plan-tratamiento.entity.ts) · **Migración:** `Treatments1800000000014`
- **Módulo Nest:** `src/clinica/clinica.module.ts` · **Servicios:** `src/clinica/treatments.service.ts`
- **DDL:** [ddl/planes_tratamiento.ddl](ddl/planes_tratamiento.ddl)

| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |
|---|---|---|---|---|---|---|
| `id` | int unsigned | no |  | auto_increment | PK UK |  |
| `clinic_id` | int unsigned | no |  |  | FK UK | `clinics.id`, `pacientes.clinic_id`, `profesionales.clinic_id` |
| `paciente_id` | int unsigned | no |  |  | FK | `pacientes.id` |
| `profesional_id` | int unsigned | no |  |  | FK | `profesionales.id` |
| `titulo` | varchar(150) | no |  |  |  |  |
| `observaciones` | text | sí |  |  |  |  |
| `status` | varchar(12) | no |  |  |  |  |
| `version` | int unsigned | no | 1 |  |  |  |
| `moneda` | char(3) | no | PYG |  |  |  |
| `subtotal` | bigint unsigned | no | 0 |  |  |  |
| `descuento` | bigint unsigned | no | 0 |  |  |  |
| `descuento_motivo` | varchar(300) | sí |  |  |  |  |
| `total` | bigint unsigned | no | 0 |  |  |  |
| `decision_at` | datetime(6) | sí |  |  |  |  |
| `decision_nota` | varchar(300) | sí |  |  |  |  |
| `created_by` | int unsigned | no |  |  | FK | `usuarios.id` |
| `updated_by` | int unsigned | sí |  |  | FK | `usuarios.id` |
| `created_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) |  |  |  |
| `updated_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) | on update CURRENT_TIMESTAMP(6) |  |  |

**Referencia a:**

- `fk_planes_tratamiento_clinic_id`: (clinic_id) → [clinics](#clinics)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Ancla al tenant (clinics)
- `fk_planes_tratamiento_created_by`: (created_by) → [usuarios](#usuarios)(id) · 1:N, obligatoria · ON DELETE RESTRICT · Referencia a tabla compartida
- `fk_planes_tratamiento_paciente`: (clinic_id, paciente_id) → [pacientes](#pacientes)(clinic_id, id) · 1:N, obligatoria · ON DELETE RESTRICT · FK compuesta con clinic_id: la base garantiza la misma clínica
- `fk_planes_tratamiento_profesional`: (clinic_id, profesional_id) → [profesionales](#profesionales)(clinic_id, id) · 1:N, obligatoria · ON DELETE RESTRICT · FK compuesta con clinic_id: la base garantiza la misma clínica
- `fk_planes_tratamiento_updated_by`: (updated_by) → [usuarios](#usuarios)(id) · 1:N, opcional · ON DELETE RESTRICT · Referencia a tabla compartida

**Referenciada por:**

- [plan_items](#plan_items).(clinic_id, plan_id) — `fk_plan_items_plan` (1:N)
- [plan_versiones](#plan_versiones).(clinic_id, plan_id) — `fk_plan_versiones_plan` (1:N)

**Índices:**

- `fk_planes_tratamiento_created_by` (created_by)
- `fk_planes_tratamiento_profesional` (clinic_id, profesional_id)
- `fk_planes_tratamiento_updated_by` (updated_by)
- `idx_planes_tratamiento_paciente` (clinic_id, paciente_id, status)
- `uq_planes_tratamiento_clinic_id_id` UNIQUE (clinic_id, id)

**CHECK:**

- `chk_planes_tratamiento_descuento`: `((descuento = 0) or (descuento_motivo is not null))`
- `chk_planes_tratamiento_moneda`: `(moneda = _utf8mb4\'PYG\')`
- `chk_planes_tratamiento_status`: `(status in (_utf8mb4\'draft\',_utf8mb4\'proposed\',_utf8mb4\'accepted\',_utf8mb4\'rejected\',_utf8mb4\'in_progress\',_utf8mb4\'completed\',_utf8mb4\'cancelled\'))`
- `chk_planes_tratamiento_titulo`: `(char_length(trim(titulo)) > 0)`
- `chk_planes_tratamiento_total`: `((descuento <= subtotal) and (total = (subtotal - descuento)))`

### procedure_catalog

Catálogo global de procedimientos: precio sugerido en PYG, requisitos de pieza/superficie y hallazgo resultante.

- **Multitenancy:** Compartida · **Clasificación:** catálogo global · **Engine/collation:** InnoDB / utf8mb4_unicode_ci
- **Clave primaria:** (id)
- **Entidad:** `ProcedureCatalog` (src/clinica/entities/procedure-catalog.entity.ts) · **Migración:** `Treatments1800000000014`
- **Módulo Nest:** `src/clinica/clinica.module.ts` · **Servicios:** `src/clinica/clinic-procedures.service.ts`, `src/clinica/platform-clinical-catalogs.service.ts`, `src/clinica/treatments.service.ts`
- **DDL:** [ddl/procedure_catalog.ddl](ddl/procedure_catalog.ddl)

| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |
|---|---|---|---|---|---|---|
| `id` | int unsigned | no |  | auto_increment | PK |  |
| `code` | varchar(40) | no |  |  | UK |  |
| `name` | varchar(150) | no |  |  |  |  |
| `requires` | varchar(10) | no |  |  |  |  |
| `default_price` | bigint unsigned | no | 0 |  |  |  |
| `result_finding_type_id` | int unsigned | sí |  |  | FK | `dental_finding_types.id` |
| `active` | tinyint(1) | no | 1 |  |  |  |
| `sort_order` | smallint unsigned | no | 100 |  |  |  |
| `created_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) |  |  |  |
| `updated_at` | datetime(6) | no | CURRENT_TIMESTAMP(6) | on update CURRENT_TIMESTAMP(6) |  |  |

**Referencia a:**

- `fk_procedure_catalog_result_finding`: (result_finding_type_id) → [dental_finding_types](#dental_finding_types)(id) · 1:N, opcional · ON DELETE RESTRICT · Entre tablas compartidas

**Referenciada por:**

- [plan_items](#plan_items).(procedure_id) — `fk_plan_items_procedure` (1:N)

**Índices:**

- `fk_procedure_catalog_result_finding` (result_finding_type_id)
- `uq_procedure_catalog_code` UNIQUE (code)

**CHECK:**

- `chk_procedure_catalog_requires`: `(requires in (_utf8mb4\'none\',_utf8mb4\'tooth\',_utf8mb4\'surface\'))`

## Infraestructura

Tablas técnicas de TypeORM.

Módulos responsables: `src/database`. Diagrama: [der/infraestructura.mmd](der/infraestructura.mmd).

### migrations

Registro de migraciones aplicadas que mantiene TypeORM. No tiene entidad.

- **Multitenancy:** Compartida · **Clasificación:** infraestructura · **Engine/collation:** InnoDB / utf8mb4_unicode_ci
- **Clave primaria:** (id)
- **Entidad:** — · **Migración:** —
- **Módulo Nest:** — · **Servicios:** —
- **DDL:** [ddl/migrations.ddl](ddl/migrations.ddl)

| Columna | Tipo | Nulo | Default | Extra | Claves | Referencia |
|---|---|---|---|---|---|---|
| `id` | int | no |  | auto_increment | PK |  |
| `timestamp` | bigint | no |  |  |  |  |
| `name` | varchar(255) | no |  |  |  |  |
