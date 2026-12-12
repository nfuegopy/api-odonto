# DDL por tabla

Captura de solo lectura de `SHOW CREATE TABLE` en `odontologia_api_test` (MySQL 8.0.40, 2026-12-12). Un archivo `.ddl` por tabla; la extensión no es `.sql` a propósito: el `.gitignore` excluye `*.sql` (volcados) y estos archivos no son scripts ejecutables. La fuente de verdad sigue siendo cada migración.

| Tabla | Dominio | Multitenancy | Migración que la crea | Modificada por |
|---|---|---|---|---|
| [ciudades](ciudades.ddl) | Referenciales | Compartida | IdentityLegacyBaseline1800000000001 | AccountAndGeographicKeys1800000000002 |
| [clinic_agenda_settings](clinic_agenda_settings.ddl) | Agenda | Por clínica | AgendaSchedules1800000000011 | — |
| [clinic_employees](clinic_employees.ddl) | Organización y multitenancy | Por clínica | MembershipsAndEmployees1800000000006 | ClinicEmployeesPersona1800000000015 |
| [clinic_invitation_roles](clinic_invitation_roles.ddl) | Organización y multitenancy | Por clínica | InvitationsAndEvents1800000000007 | — |
| [clinic_invitations](clinic_invitations.ddl) | Organización y multitenancy | Por clínica | InvitationsAndEvents1800000000007 | — |
| [clinic_membership_roles](clinic_membership_roles.ddl) | Organización y multitenancy | Por clínica | MembershipsAndEmployees1800000000006 | — |
| [clinic_memberships](clinic_memberships.ddl) | Organización y multitenancy | Por clínica | MembershipsAndEmployees1800000000006 | — |
| [clinic_permissions](clinic_permissions.ddl) | Organización y multitenancy | Compartida | ClinicsAndRoles1800000000005 | — |
| [clinic_personas](clinic_personas.ddl) | Pacientes y profesionales | Por clínica | ClinicPersonasPatientsProfessionals1800000000009 | — |
| [clinic_role_permissions](clinic_role_permissions.ddl) | Organización y multitenancy | Compartida | ClinicsAndRoles1800000000005 | — |
| [clinic_roles](clinic_roles.ddl) | Organización y multitenancy | Compartida | ClinicsAndRoles1800000000005 | — |
| [clinics](clinics.ddl) | Organización y multitenancy | Raíz del tenant | ClinicsAndRoles1800000000005 | — |
| [consultas](consultas.ddl) | Ficha clínica | Por clínica | ClinicalRecords1800000000012 | — |
| [dental_finding_types](dental_finding_types.ddl) | Odontograma | Compartida | Odontogram1800000000013 | — |
| [departamentos](departamentos.ddl) | Referenciales | Compartida | IdentityLegacyBaseline1800000000001 | AccountAndGeographicKeys1800000000002 |
| [diagnosticos](diagnosticos.ddl) | Diagnósticos, planes y presupuestos | Por clínica | Treatments1800000000014 | — |
| [email_verification_tokens](email_verification_tokens.ddl) | Identidad y autenticación | Compartida | EmailVerification1800000000003 | — |
| [migrations](migrations.ddl) | Infraestructura | Compartida | — | — |
| [odontograma_registros](odontograma_registros.ddl) | Odontograma | Por clínica | Odontogram1800000000013 | — |
| [odontogramas](odontogramas.ddl) | Odontograma | Por clínica | Odontogram1800000000013 | — |
| [paciente_antecedentes](paciente_antecedentes.ddl) | Ficha clínica | Por clínica | ClinicalRecords1800000000012 | — |
| [pacientes](pacientes.ddl) | Pacientes y profesionales | Por clínica | ClinicPersonasPatientsProfessionals1800000000009 | — |
| [paises](paises.ddl) | Referenciales | Compartida | IdentityLegacyBaseline1800000000001 | AccountAndGeographicKeys1800000000002 |
| [password_reset_tokens](password_reset_tokens.ddl) | Identidad y autenticación | Compartida | IdentityLegacyBaseline1800000000001 | HashedAuthTokens1800000000008 |
| [persona_documentos](persona_documentos.ddl) | Identidad y autenticación | Compartida | IdentityLegacyBaseline1800000000001 | — |
| [personas](personas.ddl) | Identidad y autenticación | Compartida | IdentityLegacyBaseline1800000000001 | — |
| [plan_items](plan_items.ddl) | Diagnósticos, planes y presupuestos | Por clínica | Treatments1800000000014 | — |
| [plan_versiones](plan_versiones.ddl) | Diagnósticos, planes y presupuestos | Por clínica | Treatments1800000000014 | — |
| [planes_tratamiento](planes_tratamiento.ddl) | Diagnósticos, planes y presupuestos | Por clínica | Treatments1800000000014 | — |
| [platform_roles](platform_roles.ddl) | Identidad y autenticación | Compartida | PlatformRoles1800000000004 | — |
| [procedure_catalog](procedure_catalog.ddl) | Diagnósticos, planes y presupuestos | Compartida | Treatments1800000000014 | — |
| [profesional_horarios](profesional_horarios.ddl) | Agenda | Por clínica | AgendaSchedules1800000000011 | — |
| [profesionales](profesionales.ddl) | Pacientes y profesionales | Por clínica | ClinicPersonasPatientsProfessionals1800000000009 | — |
| [refresh_tokens](refresh_tokens.ddl) | Identidad y autenticación | Compartida | IdentityLegacyBaseline1800000000001 | HashedAuthTokens1800000000008 |
| [roles](roles.ddl) | Identidad y autenticación | Compartida | IdentityLegacyBaseline1800000000001 | — |
| [security_events](security_events.ddl) | Identidad y autenticación | Clínica opcional | InvitationsAndEvents1800000000007 | — |
| [tipos_documento](tipos_documento.ddl) | Referenciales | Compartida | IdentityLegacyBaseline1800000000001 | — |
| [turnos](turnos.ddl) | Agenda | Por clínica | Appointments1800000000010 | — |
| [user_platform_roles](user_platform_roles.ddl) | Identidad y autenticación | Compartida | PlatformRoles1800000000004 | — |
| [usuarios](usuarios.ddl) | Identidad y autenticación | Compartida | IdentityLegacyBaseline1800000000001 | AccountAndGeographicKeys1800000000002 |
