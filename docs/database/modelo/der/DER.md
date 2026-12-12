# DER del modelo de datos

> Generado por `tools/db-docs/generar.cjs` desde el esquema real de `odontologia_api_test` (MySQL 8.0.40, 2026-12-12). No editar a mano: regenerar.
> Cada diagrama de dominio incluye, con solo su clave primaria, las tablas de otros dominios que referencia o que lo referencian.
> Cardinalidad: `||` exactamente uno · `|o` cero o uno (FK nullable) · `o{` cero o muchos · `o|` cero o uno (FK con índice único: 1:1).

## Identidad y autenticación

Cuentas de usuario globales, persona heredada de la cuenta, tokens de sesión, recuperación y verificación de correo, roles de plataforma y auditoría de seguridad.

```mermaid
---
title: Identidad y autenticación — odontologia_api_test (2026-12-12)
---
erDiagram
  email_verification_tokens {
    int_unsigned id PK
    int_unsigned user_id FK, UK
    varchar(32) purpose UK
    varchar(255) email_normalized
    int_unsigned email_version
    binary(32) token_hash UK
    tinyint_unsigned active_slot UK "NULL"
    datetime(6) created_at
    datetime(6) expires_at
    datetime(6) consumed_at "NULL"
    datetime(6) revoked_at "NULL"
  }
  password_reset_tokens {
    int_unsigned id PK
    int_unsigned usuario_id FK
    binary(32) token_hash UK
    timestamp expira_en
    tinyint usado
    timestamp(6) created_at
  }
  persona_documentos {
    int_unsigned id PK
    varchar(50) numero
    date fecha_vencimiento "NULL"
    int_unsigned persona_id FK
    int_unsigned tipo_documento_id FK
  }
  personas {
    int_unsigned id PK
    varchar(100) nombre
    varchar(100) apellido
    varchar(20) telefono "NULL"
    varchar(255) direccion "NULL"
    int_unsigned ciudad_id FK "NULL"
  }
  platform_roles {
    int_unsigned id PK
    varchar(64) code UK
    varchar(100) name
    text description "NULL"
    datetime(6) created_at
    datetime(6) updated_at
  }
  refresh_tokens {
    int_unsigned id PK
    int_unsigned usuario_id FK
    binary(32) token_hash UK
    timestamp expira_en
    tinyint revocado
    timestamp(6) created_at
  }
  roles {
    int_unsigned id PK
    varchar(50) nombre UK
    text descripcion "NULL"
  }
  security_events {
    int_unsigned id PK
    varchar(64) event_type
    varchar(20) result
    int_unsigned actor_user_id FK "NULL"
    int_unsigned subject_user_id FK "NULL"
    int_unsigned clinic_id FK "NULL"
    int_unsigned invitation_id FK "NULL"
    json details "NULL"
    datetime(6) occurred_at
  }
  user_platform_roles {
    int_unsigned id PK
    int_unsigned user_id FK, UK
    int_unsigned role_id FK, UK
    varchar(20) status
    datetime(6) revoked_at "NULL"
    int_unsigned version
    datetime(6) created_at
    datetime(6) updated_at
  }
  usuarios {
    int_unsigned id PK
    varchar(255) email UK
    varchar(255) password
    int_unsigned persona_id FK
    int_unsigned rol_id FK "NULL"
    timestamp fecha_creacion
    tinyint activo
    tinyint es_temporal
    varchar(255) email_normalized UK
    varchar(20) account_status
    datetime(6) email_verified_at "NULL"
    int_unsigned email_version
    int_unsigned authz_version
  }
  ciudades {
    int_unsigned id PK "tabla de otro dominio"
  }
  clinic_agenda_settings {
    int_unsigned clinic_id PK, FK "tabla de otro dominio"
  }
  clinic_invitations {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  clinic_memberships {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  clinic_personas {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  clinics {
    int_unsigned id PK "tabla de otro dominio"
  }
  consultas {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  diagnosticos {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  odontograma_registros {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  odontogramas {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  paciente_antecedentes {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  pacientes {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  plan_items {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  plan_versiones {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  planes_tratamiento {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  profesional_horarios {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  profesionales {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  tipos_documento {
    int_unsigned id PK "tabla de otro dominio"
  }
  turnos {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  usuarios |o--o{ clinic_agenda_settings : "fk_clinic_agenda_settings_updated_by"
  usuarios |o--o{ clinic_invitations : "fk_clinic_invitations_accepted_by"
  usuarios ||--o{ clinic_invitations : "fk_clinic_invitations_invited_by"
  usuarios |o--o{ clinic_invitations : "fk_clinic_invitations_invited_user_id"
  usuarios |o--o{ clinic_invitations : "fk_clinic_invitations_revoked_by"
  usuarios ||--o{ clinic_memberships : "fk_clinic_memberships_user_id"
  usuarios ||--o{ clinic_personas : "fk_clinic_personas_created_by"
  usuarios ||--o{ consultas : "fk_consultas_created_by"
  usuarios |o--o{ consultas : "fk_consultas_updated_by"
  usuarios ||--o{ diagnosticos : "fk_diagnosticos_created_by"
  usuarios ||--o{ email_verification_tokens : "fk_email_verification_tokens_user_id"
  usuarios |o--o{ odontograma_registros : "fk_odontograma_registros_cerrado_by"
  usuarios ||--o{ odontograma_registros : "fk_odontograma_registros_created_by"
  usuarios ||--o{ odontogramas : "fk_odontogramas_updated_by"
  usuarios ||--o{ paciente_antecedentes : "fk_paciente_antecedentes_updated_by"
  usuarios ||--o{ pacientes : "fk_pacientes_created_by"
  usuarios ||--o{ password_reset_tokens : "fk_password_reset_tokens_usuario_id"
  personas ||--o{ persona_documentos : "fk_persona_documentos_persona_id"
  tipos_documento ||--o{ persona_documentos : "fk_persona_documentos_tipo_documento_id"
  ciudades |o--o{ personas : "fk_personas_ciudad_id"
  usuarios ||--o{ plan_items : "fk_plan_items_created_by"
  usuarios |o--o{ plan_items : "fk_plan_items_updated_by"
  usuarios ||--o{ plan_versiones : "fk_plan_versiones_created_by"
  usuarios ||--o{ planes_tratamiento : "fk_planes_tratamiento_created_by"
  usuarios |o--o{ planes_tratamiento : "fk_planes_tratamiento_updated_by"
  usuarios ||--o{ profesional_horarios : "fk_profesional_horarios_created_by"
  usuarios ||--o{ profesionales : "fk_profesionales_created_by"
  usuarios ||--o{ refresh_tokens : "fk_refresh_tokens_usuario_id"
  usuarios |o--o{ security_events : "fk_security_events_actor_user_id"
  clinics |o--o{ security_events : "fk_security_events_clinic_id"
  clinic_invitations |o--o{ security_events : "fk_security_events_invitation_id"
  usuarios |o--o{ security_events : "fk_security_events_subject_user_id"
  usuarios ||--o{ turnos : "fk_turnos_created_by"
  usuarios |o--o{ turnos : "fk_turnos_updated_by"
  platform_roles ||--o{ user_platform_roles : "fk_user_platform_roles_role_id"
  usuarios ||--o{ user_platform_roles : "fk_user_platform_roles_user_id"
  personas ||--o{ usuarios : "FK_899199fd151861c079720cc508f"
  roles |o--o{ usuarios : "FK_9e519760a660751f4fa21453d3e"
```

## Referenciales

Catálogos heredados globales: geografía (países, departamentos, ciudades) y tipos de documento.

```mermaid
---
title: Referenciales — odontologia_api_test (2026-12-12)
---
erDiagram
  ciudades {
    int_unsigned id PK
    varchar(100) nombre
    int_unsigned departamento_id FK, UK
    varchar(64) codigo_aplicacion UK
    varchar(32) codigo_oficial UK "NULL"
  }
  departamentos {
    int_unsigned id PK
    varchar(100) nombre
    int_unsigned pais_id FK, UK
    varchar(64) codigo_aplicacion UK
    varchar(32) codigo_oficial UK "NULL"
    varchar(20) tipo
  }
  paises {
    int_unsigned id PK
    varchar(100) nombre UK
    varchar(64) codigo_aplicacion UK
    varchar(32) codigo_oficial UK "NULL"
  }
  tipos_documento {
    int_unsigned id PK
    varchar(100) nombre UK
    varchar(10) codigo UK
  }
  persona_documentos {
    int_unsigned id PK "tabla de otro dominio"
  }
  personas {
    int_unsigned id PK "tabla de otro dominio"
  }
  departamentos ||--o{ ciudades : "fk_ciudades_departamento_id"
  paises ||--o{ departamentos : "fk_departamentos_pais_id"
  tipos_documento ||--o{ persona_documentos : "fk_persona_documentos_tipo_documento_id"
  ciudades |o--o{ personas : "fk_personas_ciudad_id"
```

## Organización y multitenancy

Clínicas (raíz del tenant), membresías multirrol, catálogo global de roles y permisos clínicos, empleados e invitaciones.

```mermaid
---
title: Organización y multitenancy — odontologia_api_test (2026-12-12)
---
erDiagram
  clinic_employees {
    int_unsigned id PK, UK
    int_unsigned clinic_id FK, UK
    int_unsigned membership_id FK, UK "NULL"
    varchar(64) employee_code UK
    varchar(150) display_name
    varchar(20) status
    datetime(6) created_at
    datetime(6) updated_at
  }
  clinic_invitation_roles {
    int_unsigned clinic_id PK, FK
    int_unsigned invitation_id PK, FK
    int_unsigned clinic_role_id PK, FK
    datetime(6) created_at
  }
  clinic_invitations {
    int_unsigned id PK, UK
    int_unsigned clinic_id FK, UK
    varchar(255) email_normalized UK
    int_unsigned invited_user_id FK "NULL"
    int_unsigned invited_by FK
    binary(32) token_hash UK
    varchar(20) status
    tinyint_unsigned active_slot UK "NULL"
    datetime(6) created_at
    datetime(6) expires_at
    datetime(6) last_sent_at "NULL"
    smallint_unsigned resend_count
    datetime(6) accepted_at "NULL"
    int_unsigned accepted_by FK "NULL"
    datetime(6) revoked_at "NULL"
    int_unsigned revoked_by FK "NULL"
    datetime(6) updated_at
  }
  clinic_membership_roles {
    int_unsigned clinic_id PK, FK
    int_unsigned membership_id PK, FK
    int_unsigned clinic_role_id PK, FK
    varchar(20) status
    datetime(6) revoked_at "NULL"
    datetime(6) created_at
    datetime(6) updated_at
  }
  clinic_memberships {
    int_unsigned id PK, UK
    int_unsigned clinic_id FK, UK
    int_unsigned user_id FK, UK
    varchar(20) status
    int_unsigned authz_version
    datetime(6) suspended_at "NULL"
    datetime(6) revoked_at "NULL"
    datetime(6) created_at
    datetime(6) updated_at
  }
  clinic_permissions {
    int_unsigned id PK
    varchar(100) code UK
    varchar(150) name
    text description "NULL"
    datetime(6) created_at
    datetime(6) updated_at
  }
  clinic_role_permissions {
    int_unsigned id PK
    int_unsigned role_id FK, UK
    int_unsigned permission_id FK, UK
    datetime(6) created_at
  }
  clinic_roles {
    int_unsigned id PK
    varchar(64) code UK
    varchar(100) name
    text description "NULL"
    datetime(6) created_at
    datetime(6) updated_at
  }
  clinics {
    int_unsigned id PK
    varchar(150) name
    varchar(64) code UK "NULL"
    varchar(20) status
    datetime(6) created_at
    datetime(6) updated_at
  }
  clinic_agenda_settings {
    int_unsigned clinic_id PK, FK "tabla de otro dominio"
  }
  clinic_personas {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  consultas {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  diagnosticos {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  odontograma_registros {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  odontogramas {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  paciente_antecedentes {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  pacientes {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  plan_items {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  plan_versiones {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  planes_tratamiento {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  profesional_horarios {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  profesionales {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  security_events {
    int_unsigned id PK "tabla de otro dominio"
  }
  turnos {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  usuarios {
    int_unsigned id PK "tabla de otro dominio"
  }
  clinics ||--o| clinic_agenda_settings : "fk_clinic_agenda_settings_clinic_id"
  clinics ||--o{ clinic_employees : "fk_clinic_employees_clinic_id"
  clinic_memberships |o--o| clinic_employees : "fk_clinic_employees_membership"
  clinic_roles ||--o{ clinic_invitation_roles : "fk_clinic_invitation_roles_clinic_role_id"
  clinic_invitations ||--o{ clinic_invitation_roles : "fk_clinic_invitation_roles_invitation"
  usuarios |o--o{ clinic_invitations : "fk_clinic_invitations_accepted_by"
  clinics ||--o{ clinic_invitations : "fk_clinic_invitations_clinic_id"
  usuarios ||--o{ clinic_invitations : "fk_clinic_invitations_invited_by"
  usuarios |o--o{ clinic_invitations : "fk_clinic_invitations_invited_user_id"
  usuarios |o--o{ clinic_invitations : "fk_clinic_invitations_revoked_by"
  clinic_roles ||--o{ clinic_membership_roles : "fk_clinic_membership_roles_clinic_role_id"
  clinic_memberships ||--o{ clinic_membership_roles : "fk_clinic_membership_roles_membership"
  clinics ||--o{ clinic_memberships : "fk_clinic_memberships_clinic_id"
  usuarios ||--o{ clinic_memberships : "fk_clinic_memberships_user_id"
  clinics ||--o{ clinic_personas : "fk_clinic_personas_clinic_id"
  clinic_permissions ||--o{ clinic_role_permissions : "fk_clinic_role_permissions_permission_id"
  clinic_roles ||--o{ clinic_role_permissions : "fk_clinic_role_permissions_role_id"
  clinics ||--o{ consultas : "fk_consultas_clinic_id"
  clinics ||--o{ diagnosticos : "fk_diagnosticos_clinic_id"
  clinics ||--o{ odontograma_registros : "fk_odontograma_registros_clinic_id"
  clinics ||--o{ odontogramas : "fk_odontogramas_clinic_id"
  clinics ||--o{ paciente_antecedentes : "fk_paciente_antecedentes_clinic_id"
  clinics ||--o{ pacientes : "fk_pacientes_clinic_id"
  clinics ||--o{ plan_items : "fk_plan_items_clinic_id"
  clinics ||--o{ plan_versiones : "fk_plan_versiones_clinic_id"
  clinics ||--o{ planes_tratamiento : "fk_planes_tratamiento_clinic_id"
  clinics ||--o{ profesional_horarios : "fk_profesional_horarios_clinic_id"
  clinics ||--o{ profesionales : "fk_profesionales_clinic_id"
  clinic_memberships |o--o| profesionales : "fk_profesionales_membership"
  clinics |o--o{ security_events : "fk_security_events_clinic_id"
  clinic_invitations |o--o{ security_events : "fk_security_events_invitation_id"
  clinics ||--o{ turnos : "fk_turnos_clinic_id"
```

## Pacientes y profesionales

Persona por clínica (clinic_personas) y sus roles: paciente y profesional. La tabla global personas no se usa para esto.

```mermaid
---
title: Pacientes y profesionales — odontologia_api_test (2026-12-12)
---
erDiagram
  clinic_personas {
    int_unsigned id PK, UK
    int_unsigned clinic_id FK, UK
    varchar(100) nombre
    varchar(100) apellido
    varchar(20) documento_tipo UK "NULL"
    varchar(50) documento_numero UK "NULL"
    date fecha_nacimiento "NULL"
    varchar(30) telefono "NULL"
    varchar(255) email "NULL"
    varchar(255) direccion "NULL"
    varchar(100) ciudad "NULL"
    varchar(20) status
    int_unsigned created_by FK
    datetime(6) created_at
    datetime(6) updated_at
  }
  pacientes {
    int_unsigned id PK, UK
    int_unsigned clinic_id FK, UK
    int_unsigned persona_id FK, UK
    int_unsigned numero_ficha UK
    varchar(20) status
    int_unsigned responsable_persona_id FK "NULL"
    varchar(40) responsable_relacion "NULL"
    int_unsigned created_by FK
    datetime(6) created_at
    datetime(6) updated_at
  }
  profesionales {
    int_unsigned id PK, UK
    int_unsigned clinic_id FK, UK
    int_unsigned persona_id FK, UK
    varchar(50) matricula UK "NULL"
    varchar(60) especialidad
    int_unsigned membership_id FK, UK "NULL"
    varchar(20) status
    int_unsigned created_by FK
    datetime(6) created_at
    datetime(6) updated_at
  }
  clinic_memberships {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  clinics {
    int_unsigned id PK "tabla de otro dominio"
  }
  consultas {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  diagnosticos {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  odontograma_registros {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  odontogramas {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  paciente_antecedentes {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  plan_items {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  planes_tratamiento {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  profesional_horarios {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  turnos {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  usuarios {
    int_unsigned id PK "tabla de otro dominio"
  }
  clinics ||--o{ clinic_personas : "fk_clinic_personas_clinic_id"
  usuarios ||--o{ clinic_personas : "fk_clinic_personas_created_by"
  pacientes ||--o{ consultas : "fk_consultas_paciente"
  profesionales ||--o{ consultas : "fk_consultas_profesional"
  pacientes ||--o{ diagnosticos : "fk_diagnosticos_paciente"
  profesionales ||--o{ diagnosticos : "fk_diagnosticos_profesional"
  pacientes ||--o{ odontograma_registros : "fk_odontograma_registros_paciente"
  profesionales ||--o{ odontograma_registros : "fk_odontograma_registros_profesional"
  pacientes ||--o| odontogramas : "fk_odontogramas_paciente"
  pacientes ||--o| paciente_antecedentes : "fk_paciente_antecedentes_paciente"
  clinics ||--o{ pacientes : "fk_pacientes_clinic_id"
  usuarios ||--o{ pacientes : "fk_pacientes_created_by"
  clinic_personas ||--o| pacientes : "fk_pacientes_persona"
  clinic_personas |o--o{ pacientes : "fk_pacientes_responsable"
  profesionales |o--o{ plan_items : "fk_plan_items_profesional"
  pacientes ||--o{ planes_tratamiento : "fk_planes_tratamiento_paciente"
  profesionales ||--o{ planes_tratamiento : "fk_planes_tratamiento_profesional"
  profesionales ||--o{ profesional_horarios : "fk_profesional_horarios_profesional"
  clinics ||--o{ profesionales : "fk_profesionales_clinic_id"
  usuarios ||--o{ profesionales : "fk_profesionales_created_by"
  clinic_memberships |o--o| profesionales : "fk_profesionales_membership"
  clinic_personas ||--o| profesionales : "fk_profesionales_persona"
  pacientes ||--o{ turnos : "fk_turnos_paciente"
  profesionales ||--o{ turnos : "fk_turnos_profesional"
```

## Agenda

Turnos, horarios semanales por profesional y configuración de agenda por clínica.

```mermaid
---
title: Agenda — odontologia_api_test (2026-12-12)
---
erDiagram
  clinic_agenda_settings {
    int_unsigned clinic_id PK, FK
    smallint_unsigned default_duration_min
    smallint_unsigned slot_step_min
    smallint utc_offset_min
    int_unsigned updated_by FK "NULL"
    datetime(6) created_at
    datetime(6) updated_at
  }
  profesional_horarios {
    int_unsigned id PK, UK
    int_unsigned clinic_id FK, UK
    int_unsigned profesional_id FK
    tinyint_unsigned dia_semana
    time hora_inicio
    time hora_fin
    int_unsigned created_by FK
    datetime(6) created_at
    datetime(6) updated_at
  }
  turnos {
    int_unsigned id PK, UK
    int_unsigned clinic_id FK, UK
    int_unsigned paciente_id FK
    int_unsigned profesional_id FK
    datetime(6) starts_at
    datetime(6) ends_at
    varchar(20) status
    varchar(200) motivo "NULL"
    varchar(200) cancel_reason "NULL"
    datetime(6) cancelled_at "NULL"
    int_unsigned created_by FK
    int_unsigned updated_by FK "NULL"
    datetime(6) created_at
    datetime(6) updated_at
  }
  clinics {
    int_unsigned id PK "tabla de otro dominio"
  }
  consultas {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  pacientes {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  plan_items {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  profesionales {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  usuarios {
    int_unsigned id PK "tabla de otro dominio"
  }
  clinics ||--o| clinic_agenda_settings : "fk_clinic_agenda_settings_clinic_id"
  usuarios |o--o{ clinic_agenda_settings : "fk_clinic_agenda_settings_updated_by"
  turnos |o--o| consultas : "fk_consultas_turno"
  turnos |o--o{ plan_items : "fk_plan_items_turno"
  clinics ||--o{ profesional_horarios : "fk_profesional_horarios_clinic_id"
  usuarios ||--o{ profesional_horarios : "fk_profesional_horarios_created_by"
  profesionales ||--o{ profesional_horarios : "fk_profesional_horarios_profesional"
  clinics ||--o{ turnos : "fk_turnos_clinic_id"
  usuarios ||--o{ turnos : "fk_turnos_created_by"
  pacientes ||--o{ turnos : "fk_turnos_paciente"
  profesionales ||--o{ turnos : "fk_turnos_profesional"
  usuarios |o--o{ turnos : "fk_turnos_updated_by"
```

## Ficha clínica

Antecedentes médicos del paciente y consultas odontológicas (datos clínicos N5).

```mermaid
---
title: Ficha clínica — odontologia_api_test (2026-12-12)
---
erDiagram
  consultas {
    int_unsigned id PK, UK
    int_unsigned clinic_id FK, UK
    int_unsigned paciente_id FK
    int_unsigned profesional_id FK
    int_unsigned turno_id FK, UK "NULL"
    datetime(6) fecha_atencion
    varchar(300) motivo
    text evolucion "NULL"
    text observaciones "NULL"
    varchar(20) status
    datetime(6) completed_at "NULL"
    datetime(6) voided_at "NULL"
    varchar(300) void_reason "NULL"
    int_unsigned created_by FK
    int_unsigned updated_by FK "NULL"
    datetime(6) created_at
    datetime(6) updated_at
  }
  paciente_antecedentes {
    int_unsigned id PK, UK
    int_unsigned clinic_id FK, UK
    int_unsigned paciente_id FK, UK
    json condiciones
    text alergias "NULL"
    text medicacion "NULL"
    text otros "NULL"
    int_unsigned updated_by FK
    datetime(6) created_at
    datetime(6) updated_at
  }
  clinics {
    int_unsigned id PK "tabla de otro dominio"
  }
  diagnosticos {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  odontograma_registros {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  pacientes {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  plan_items {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  profesionales {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  turnos {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  usuarios {
    int_unsigned id PK "tabla de otro dominio"
  }
  clinics ||--o{ consultas : "fk_consultas_clinic_id"
  usuarios ||--o{ consultas : "fk_consultas_created_by"
  pacientes ||--o{ consultas : "fk_consultas_paciente"
  profesionales ||--o{ consultas : "fk_consultas_profesional"
  turnos |o--o| consultas : "fk_consultas_turno"
  usuarios |o--o{ consultas : "fk_consultas_updated_by"
  consultas |o--o{ diagnosticos : "fk_diagnosticos_consulta"
  consultas |o--o{ odontograma_registros : "fk_odontograma_registros_consulta"
  clinics ||--o{ paciente_antecedentes : "fk_paciente_antecedentes_clinic_id"
  pacientes ||--o| paciente_antecedentes : "fk_paciente_antecedentes_paciente"
  usuarios ||--o{ paciente_antecedentes : "fk_paciente_antecedentes_updated_by"
  consultas |o--o{ plan_items : "fk_plan_items_consulta"
```

## Odontograma

Odontograma FDI por paciente con historial append-only y catálogo global de hallazgos.

```mermaid
---
title: Odontograma — odontologia_api_test (2026-12-12)
---
erDiagram
  dental_finding_types {
    int_unsigned id PK
    varchar(40) code UK
    varchar(100) name
    varchar(10) applies_to
    varchar(20) category
    char(7) color
    tinyint(1) is_absence
    tinyint(1) active
    smallint_unsigned sort_order
    datetime(6) created_at
    datetime(6) updated_at
  }
  odontograma_registros {
    int_unsigned id PK, UK
    int_unsigned clinic_id FK, UK
    int_unsigned paciente_id FK
    tinyint_unsigned pieza
    char(1) superficie "NULL"
    int_unsigned finding_type_id FK
    varchar(12) estado
    varchar(500) nota "NULL"
    int_unsigned profesional_id FK
    int_unsigned consulta_id FK "NULL"
    datetime(6) registrado_at
    int_unsigned superseded_by_id FK "NULL"
    datetime(6) cerrado_at "NULL"
    int_unsigned cerrado_by FK "NULL"
    varchar(300) motivo_cierre "NULL"
    int_unsigned created_by FK
    datetime(6) created_at
  }
  odontogramas {
    int_unsigned id PK, UK
    int_unsigned clinic_id FK, UK
    int_unsigned paciente_id FK, UK
    varchar(12) denticion
    int_unsigned updated_by FK
    datetime(6) created_at
    datetime(6) updated_at
  }
  clinics {
    int_unsigned id PK "tabla de otro dominio"
  }
  consultas {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  diagnosticos {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  pacientes {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  plan_items {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  procedure_catalog {
    int_unsigned id PK "tabla de otro dominio"
  }
  profesionales {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  usuarios {
    int_unsigned id PK "tabla de otro dominio"
  }
  odontograma_registros |o--o{ diagnosticos : "fk_diagnosticos_registro"
  usuarios |o--o{ odontograma_registros : "fk_odontograma_registros_cerrado_by"
  clinics ||--o{ odontograma_registros : "fk_odontograma_registros_clinic_id"
  consultas |o--o{ odontograma_registros : "fk_odontograma_registros_consulta"
  usuarios ||--o{ odontograma_registros : "fk_odontograma_registros_created_by"
  dental_finding_types ||--o{ odontograma_registros : "fk_odontograma_registros_finding"
  pacientes ||--o{ odontograma_registros : "fk_odontograma_registros_paciente"
  profesionales ||--o{ odontograma_registros : "fk_odontograma_registros_profesional"
  odontograma_registros |o--o{ odontograma_registros : "fk_odontograma_registros_superseded"
  clinics ||--o{ odontogramas : "fk_odontogramas_clinic_id"
  pacientes ||--o| odontogramas : "fk_odontogramas_paciente"
  usuarios ||--o{ odontogramas : "fk_odontogramas_updated_by"
  odontograma_registros |o--o{ plan_items : "fk_plan_items_registro"
  dental_finding_types |o--o{ procedure_catalog : "fk_procedure_catalog_result_finding"
```

## Diagnósticos, planes y presupuestos

Diagnósticos, planes de tratamiento con presupuesto en PYG, ítems de procedimiento, versiones inmutables y catálogo global de procedimientos. No es facturación.

```mermaid
---
title: Diagnósticos, planes y presupuestos — odontologia_api_test (2026-12-12)
---
erDiagram
  diagnosticos {
    int_unsigned id PK, UK
    int_unsigned clinic_id FK, UK
    int_unsigned paciente_id FK
    int_unsigned profesional_id FK
    int_unsigned consulta_id FK "NULL"
    int_unsigned odontograma_registro_id FK "NULL"
    tinyint_unsigned pieza "NULL"
    char(1) superficie "NULL"
    varchar(300) descripcion
    varchar(10) status
    varchar(300) status_reason "NULL"
    int_unsigned created_by FK
    datetime(6) created_at
    datetime(6) updated_at
  }
  plan_items {
    int_unsigned id PK, UK
    int_unsigned clinic_id FK, UK
    int_unsigned plan_id FK
    int_unsigned procedure_id FK
    int_unsigned diagnostico_id FK "NULL"
    tinyint_unsigned etapa
    smallint_unsigned orden
    tinyint_unsigned pieza "NULL"
    char(1) superficie "NULL"
    bigint_unsigned precio_unitario
    smallint_unsigned cantidad
    bigint_unsigned subtotal
    varchar(12) status
    date fecha_prevista "NULL"
    int_unsigned turno_id FK "NULL"
    int_unsigned consulta_id FK "NULL"
    int_unsigned profesional_id FK "NULL"
    datetime(6) realizado_at "NULL"
    int_unsigned odontograma_registro_id FK "NULL"
    text notas "NULL"
    varchar(300) cancel_reason "NULL"
    int_unsigned created_by FK
    int_unsigned updated_by FK "NULL"
    datetime(6) created_at
    datetime(6) updated_at
  }
  plan_versiones {
    int_unsigned id PK, UK
    int_unsigned clinic_id FK, UK
    int_unsigned plan_id FK, UK
    int_unsigned version UK
    varchar(20) evento
    varchar(300) motivo "NULL"
    json snapshot
    bigint_unsigned total
    int_unsigned created_by FK
    datetime(6) created_at
  }
  planes_tratamiento {
    int_unsigned id PK, UK
    int_unsigned clinic_id FK, UK
    int_unsigned paciente_id FK
    int_unsigned profesional_id FK
    varchar(150) titulo
    text observaciones "NULL"
    varchar(12) status
    int_unsigned version
    char(3) moneda
    bigint_unsigned subtotal
    bigint_unsigned descuento
    varchar(300) descuento_motivo "NULL"
    bigint_unsigned total
    datetime(6) decision_at "NULL"
    varchar(300) decision_nota "NULL"
    int_unsigned created_by FK
    int_unsigned updated_by FK "NULL"
    datetime(6) created_at
    datetime(6) updated_at
  }
  procedure_catalog {
    int_unsigned id PK
    varchar(40) code UK
    varchar(150) name
    varchar(10) requires
    bigint_unsigned default_price
    int_unsigned result_finding_type_id FK "NULL"
    tinyint(1) active
    smallint_unsigned sort_order
    datetime(6) created_at
    datetime(6) updated_at
  }
  clinics {
    int_unsigned id PK "tabla de otro dominio"
  }
  consultas {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  dental_finding_types {
    int_unsigned id PK "tabla de otro dominio"
  }
  odontograma_registros {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  pacientes {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  profesionales {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  turnos {
    int_unsigned id PK, UK "tabla de otro dominio"
  }
  usuarios {
    int_unsigned id PK "tabla de otro dominio"
  }
  clinics ||--o{ diagnosticos : "fk_diagnosticos_clinic_id"
  consultas |o--o{ diagnosticos : "fk_diagnosticos_consulta"
  usuarios ||--o{ diagnosticos : "fk_diagnosticos_created_by"
  pacientes ||--o{ diagnosticos : "fk_diagnosticos_paciente"
  profesionales ||--o{ diagnosticos : "fk_diagnosticos_profesional"
  odontograma_registros |o--o{ diagnosticos : "fk_diagnosticos_registro"
  clinics ||--o{ plan_items : "fk_plan_items_clinic_id"
  consultas |o--o{ plan_items : "fk_plan_items_consulta"
  usuarios ||--o{ plan_items : "fk_plan_items_created_by"
  diagnosticos |o--o{ plan_items : "fk_plan_items_diagnostico"
  planes_tratamiento ||--o{ plan_items : "fk_plan_items_plan"
  procedure_catalog ||--o{ plan_items : "fk_plan_items_procedure"
  profesionales |o--o{ plan_items : "fk_plan_items_profesional"
  odontograma_registros |o--o{ plan_items : "fk_plan_items_registro"
  turnos |o--o{ plan_items : "fk_plan_items_turno"
  usuarios |o--o{ plan_items : "fk_plan_items_updated_by"
  clinics ||--o{ plan_versiones : "fk_plan_versiones_clinic_id"
  usuarios ||--o{ plan_versiones : "fk_plan_versiones_created_by"
  planes_tratamiento ||--o{ plan_versiones : "fk_plan_versiones_plan"
  clinics ||--o{ planes_tratamiento : "fk_planes_tratamiento_clinic_id"
  usuarios ||--o{ planes_tratamiento : "fk_planes_tratamiento_created_by"
  pacientes ||--o{ planes_tratamiento : "fk_planes_tratamiento_paciente"
  profesionales ||--o{ planes_tratamiento : "fk_planes_tratamiento_profesional"
  usuarios |o--o{ planes_tratamiento : "fk_planes_tratamiento_updated_by"
  dental_finding_types |o--o{ procedure_catalog : "fk_procedure_catalog_result_finding"
```

## Infraestructura

Tablas técnicas de TypeORM.

```mermaid
---
title: Infraestructura — odontologia_api_test (2026-12-12)
---
erDiagram
  migrations {
    int id PK
    bigint timestamp
    varchar(255) name
  }
```

## Completo

Ver `completo.mmd` (40 tablas, 96 relaciones). Es grande para la vista previa de GitHub; para navegarlo usar el explorador (`../explorador/index.html`).
