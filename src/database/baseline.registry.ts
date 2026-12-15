import type { ExplicitClassReference } from './data-source';

export type UnsignedIntSqlType = 'int unsigned';
export type ReferentialAction = 'RESTRICT' | 'SET NULL' | 'CASCADE';

export type EntityImplementationStatus =
  | 'EXISTING_LEGACY'
  | 'EXISTING_PENDING_BASELINE_ADAPTATION'
  | 'EXISTING_PENDING_HASH_MIGRATION_08'
  | 'PENDING_NEW_ENTITY';

export type MigrationImplementationStatus = 'PENDING_IMPLEMENTATION';

export const BASELINE_REGISTRY_STATUS = 'INCOMPLETE' as const;

export const BASELINE_INCOMPLETE_REASONS = deepFreeze({
  PENDING_ENTITIES:
    'ENTITIES_NEW_AND_ADAPTED_PENDING_IMPLEMENTATION_AND_REVIEW',
  PENDING_MIGRATIONS:
    'EIGHT_ORDERED_MIGRATIONS_PENDING_IMPLEMENTATION_AND_REVIEW',
  PENDING_METADATA_AND_DDL_VALIDATION:
    'FINAL_METADATA_AND_DDL_VALIDATION_PENDING',
  UNRESOLVED_UTC_POOL_SESSION: 'UTC_POOL_SESSION_ENFORCEMENT_UNRESOLVED',
} as const);

export interface PrimaryKeyDescriptor {
  readonly columns: readonly string[];
  readonly dbType: UnsignedIntSqlType;
  readonly composite: boolean;
}

export interface ForeignKeyDescriptor {
  readonly columns: readonly string[];
  readonly referencedTable: string;
  readonly referencedColumns: readonly string[];
  readonly dbType: UnsignedIntSqlType;
  readonly nullable: boolean;
  readonly onDelete: ReferentialAction;
  readonly onUpdate: ReferentialAction;
  readonly baseline01TransitionalOnDelete?: ReferentialAction;
}

export interface ExpectedEntityDescriptor {
  readonly tableName: string;
  readonly exportName: string;
  readonly modulePath: string;
  readonly implementationStatus: EntityImplementationStatus;
  readonly primaryKey: PrimaryKeyDescriptor;
  readonly foreignKeys: readonly ForeignKeyDescriptor[];
  readonly uniqueAndCheckInvariants: readonly string[];
}

export interface ExpectedMigrationDescriptor {
  readonly order:
    | 1
    | 2
    | 3
    | 4
    | 5
    | 6
    | 7
    | 8
    | 9
    | 10
    | 11
    | 12
    | 13
    | 14
    | 15
    | 16
    | 17
    | 18
    | 19
    | 20
    | 21;
  readonly versionTimestamp: string;
  readonly baseName: string;
  readonly className: string;
  readonly fileName: string;
  readonly modulePath: string;
  readonly dependsOnOrders: readonly number[];
  readonly status: MigrationImplementationStatus;
  readonly scopeSummary: string;
}

export interface DeclarativeBaselineManifest {
  readonly status: typeof BASELINE_REGISTRY_STATUS;
  readonly isExecutable: false;
  readonly incompleteReasons: typeof BASELINE_INCOMPLETE_REASONS;
  readonly entities: readonly ExpectedEntityDescriptor[];
  readonly migrations: readonly ExpectedMigrationDescriptor[];
}

export interface ExecutableBaselineRegistry {
  readonly entities: readonly ExplicitClassReference[];
  readonly migrations: readonly ExplicitClassReference[];
}

function deepFreeze<T>(target: T): Readonly<T> {
  if (typeof target !== 'object' || target === null) {
    return target;
  }

  Object.freeze(target);

  for (const key of Reflect.ownKeys(target)) {
    const value = (target as Record<PropertyKey, unknown>)[key];
    if (
      typeof value === 'object' &&
      value !== null &&
      !Object.isFrozen(value)
    ) {
      deepFreeze(value);
    }
  }

  return target;
}

export const EXPECTED_BASELINE_ENTITIES: readonly ExpectedEntityDescriptor[] =
  deepFreeze([
    {
      tableName: 'paises',
      exportName: 'Pais',
      modulePath: 'src/referenciales/geograficos/pais/entities/pais.entity.ts',
      implementationStatus: 'EXISTING_PENDING_BASELINE_ADAPTATION',
      primaryKey: {
        columns: ['id'],
        dbType: 'int unsigned',
        composite: false,
      },
      foreignKeys: [],
      uniqueAndCheckInvariants: [
        'codigo_aplicacion UNIQUE estable',
        'codigo_oficial nullable UNIQUE',
      ],
    },
    {
      tableName: 'departamentos',
      exportName: 'Departamento',
      modulePath:
        'src/referenciales/geograficos/departamento/entities/departamento.entity.ts',
      implementationStatus: 'EXISTING_PENDING_BASELINE_ADAPTATION',
      primaryKey: {
        columns: ['id'],
        dbType: 'int unsigned',
        composite: false,
      },
      foreignKeys: [
        {
          columns: ['pais_id'],
          referencedTable: 'paises',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
      ],
      uniqueAndCheckInvariants: [
        'UNIQUE(pais_id,codigo_aplicacion)',
        'UNIQUE(pais_id,codigo_oficial)',
        'tipo IN (department,capital) para alias Asunción',
      ],
    },
    {
      tableName: 'ciudades',
      exportName: 'Ciudad',
      modulePath:
        'src/referenciales/geograficos/ciudad/entities/ciudad.entity.ts',
      implementationStatus: 'EXISTING_PENDING_BASELINE_ADAPTATION',
      primaryKey: {
        columns: ['id'],
        dbType: 'int unsigned',
        composite: false,
      },
      foreignKeys: [
        {
          columns: ['departamento_id'],
          referencedTable: 'departamentos',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
      ],
      uniqueAndCheckInvariants: [
        'UNIQUE(departamento_id,codigo_oficial)',
        'UNIQUE(departamento_id,codigo_aplicacion)',
      ],
    },
    {
      tableName: 'tipos_documento',
      exportName: 'TipoDocumento',
      modulePath:
        'src/referenciales/parametros/tipos-documento/entities/tipos-documento.entity.ts',
      implementationStatus: 'EXISTING_LEGACY',
      primaryKey: {
        columns: ['id'],
        dbType: 'int unsigned',
        composite: false,
      },
      foreignKeys: [],
      uniqueAndCheckInvariants: [
        'catálogo inicial vacío hasta procedencia aprobada',
      ],
    },
    {
      tableName: 'personas',
      exportName: 'Persona',
      modulePath: 'src/gestion/personas/entities/persona.entity.ts',
      implementationStatus: 'EXISTING_LEGACY',
      primaryKey: {
        columns: ['id'],
        dbType: 'int unsigned',
        composite: false,
      },
      foreignKeys: [
        {
          columns: ['ciudad_id'],
          referencedTable: 'ciudades',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: true,
          onDelete: 'SET NULL',
          onUpdate: 'RESTRICT',
        },
      ],
      uniqueAndCheckInvariants: [
        'baseline 01 conserva SET NULL heredado en ciudad_id sin CHECK sobre esa FK',
      ],
    },
    {
      tableName: 'persona_documentos',
      exportName: 'PersonaDocumento',
      modulePath:
        'src/gestion/persona-documentos/entities/persona-documento.entity.ts',
      implementationStatus: 'EXISTING_LEGACY',
      primaryKey: {
        columns: ['id'],
        dbType: 'int unsigned',
        composite: false,
      },
      foreignKeys: [
        {
          columns: ['persona_id'],
          referencedTable: 'personas',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'CASCADE',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['tipo_documento_id'],
          referencedTable: 'tipos_documento',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
      ],
      uniqueAndCheckInvariants: [
        'baseline 01 conserva CASCADE heredado en persona_id',
      ],
    },
    {
      tableName: 'roles',
      exportName: 'Role',
      modulePath: 'src/referenciales/parametros/roles/entities/role.entity.ts',
      implementationStatus: 'EXISTING_LEGACY',
      primaryKey: {
        columns: ['id'],
        dbType: 'int unsigned',
        composite: false,
      },
      foreignKeys: [],
      uniqueAndCheckInvariants: [
        'tabla conservada por compatibilidad de metadata; sin seed Administrador',
      ],
    },
    {
      tableName: 'usuarios',
      exportName: 'Usuario',
      modulePath: 'src/gestion/usuarios/entities/usuario.entity.ts',
      implementationStatus: 'EXISTING_PENDING_BASELINE_ADAPTATION',
      primaryKey: {
        columns: ['id'],
        dbType: 'int unsigned',
        composite: false,
      },
      foreignKeys: [
        {
          columns: ['persona_id'],
          referencedTable: 'personas',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['rol_id'],
          referencedTable: 'roles',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: true,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
      ],
      uniqueAndCheckInvariants: [
        'UNIQUE(email_normalized)',
        "account_status NOT NULL default 'pending_email' IN ('pending_email','active','suspended','disabled')",
        "CHECK (activo IN (0,1) AND activo = (account_status = 'active'))",
        "CHECK ((account_status = 'active' AND email_verified_at IS NOT NULL) OR (account_status = 'pending_email' AND email_verified_at IS NULL) OR (account_status IN ('suspended','disabled')))",
      ],
    },
    {
      tableName: 'refresh_tokens',
      exportName: 'RefreshToken',
      modulePath: 'src/auth/entities/refresh-token.entity.ts',
      implementationStatus: 'EXISTING_PENDING_HASH_MIGRATION_08',
      primaryKey: {
        columns: ['id'],
        dbType: 'int unsigned',
        composite: false,
      },
      foreignKeys: [
        {
          columns: ['usuario_id'],
          referencedTable: 'usuarios',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
          baseline01TransitionalOnDelete: 'CASCADE',
        },
      ],
      uniqueAndCheckInvariants: [
        'baseline 01 conserva CASCADE transitorio; migración 08 cambia a RESTRICT y token_hash UNIQUE binary(32)',
      ],
    },
    {
      tableName: 'password_reset_tokens',
      exportName: 'PasswordResetToken',
      modulePath: 'src/auth/entities/password-reset-token.entity.ts',
      implementationStatus: 'EXISTING_PENDING_HASH_MIGRATION_08',
      primaryKey: {
        columns: ['id'],
        dbType: 'int unsigned',
        composite: false,
      },
      foreignKeys: [
        {
          columns: ['usuario_id'],
          referencedTable: 'usuarios',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
          baseline01TransitionalOnDelete: 'CASCADE',
        },
      ],
      uniqueAndCheckInvariants: [
        'baseline 01 conserva CASCADE transitorio; migración 08 cambia a RESTRICT y token_hash UNIQUE binary(32)',
      ],
    },
    {
      tableName: 'platform_roles',
      exportName: 'PlatformRole',
      modulePath: 'src/identidad/entities/platform-role.entity.ts',
      implementationStatus: 'PENDING_NEW_ENTITY',
      primaryKey: {
        columns: ['id'],
        dbType: 'int unsigned',
        composite: false,
      },
      foreignKeys: [],
      uniqueAndCheckInvariants: [
        'UNIQUE(code)',
        'catálogo de plataforma separado de clinic_roles',
      ],
    },
    {
      tableName: 'user_platform_roles',
      exportName: 'UserPlatformRole',
      modulePath: 'src/identidad/entities/user-platform-role.entity.ts',
      implementationStatus: 'PENDING_NEW_ENTITY',
      primaryKey: {
        columns: ['id'],
        dbType: 'int unsigned',
        composite: false,
      },
      foreignKeys: [
        {
          columns: ['user_id'],
          referencedTable: 'usuarios',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['role_id'],
          referencedTable: 'platform_roles',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
      ],
      uniqueAndCheckInvariants: [
        'UNIQUE(user_id,role_id)',
        'cero asignaciones en seed',
      ],
    },
    {
      tableName: 'clinics',
      exportName: 'Clinic',
      modulePath: 'src/organizacion/entities/clinic.entity.ts',
      implementationStatus: 'PENDING_NEW_ENTITY',
      primaryKey: {
        columns: ['id'],
        dbType: 'int unsigned',
        composite: false,
      },
      foreignKeys: [],
      uniqueAndCheckInvariants: [
        'UNIQUE(id)',
        'tenant empresa=clínica sin fiscalidad ni RUC obligatorio',
      ],
    },
    {
      tableName: 'clinic_roles',
      exportName: 'ClinicRole',
      modulePath: 'src/organizacion/entities/clinic-role.entity.ts',
      implementationStatus: 'PENDING_NEW_ENTITY',
      primaryKey: {
        columns: ['id'],
        dbType: 'int unsigned',
        composite: false,
      },
      foreignKeys: [],
      uniqueAndCheckInvariants: [
        'UNIQUE(code)',
        'staff_future reservado sin permisos',
      ],
    },
    {
      tableName: 'clinic_permissions',
      exportName: 'ClinicPermission',
      modulePath: 'src/organizacion/entities/clinic-permission.entity.ts',
      implementationStatus: 'PENDING_NEW_ENTITY',
      primaryKey: {
        columns: ['id'],
        dbType: 'int unsigned',
        composite: false,
      },
      foreignKeys: [],
      uniqueAndCheckInvariants: ['UNIQUE(code)'],
    },
    {
      tableName: 'clinic_role_permissions',
      exportName: 'ClinicRolePermission',
      modulePath: 'src/organizacion/entities/clinic-role-permission.entity.ts',
      implementationStatus: 'PENDING_NEW_ENTITY',
      primaryKey: {
        columns: ['id'],
        dbType: 'int unsigned',
        composite: false,
      },
      foreignKeys: [
        {
          columns: ['role_id'],
          referencedTable: 'clinic_roles',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['permission_id'],
          referencedTable: 'clinic_permissions',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
      ],
      uniqueAndCheckInvariants: [
        'UNIQUE(role_id,permission_id)',
        'FKs no admiten platform_roles',
      ],
    },
    {
      tableName: 'clinic_memberships',
      exportName: 'ClinicMembership',
      modulePath: 'src/organizacion/entities/clinic-membership.entity.ts',
      implementationStatus: 'PENDING_NEW_ENTITY',
      primaryKey: {
        columns: ['id'],
        dbType: 'int unsigned',
        composite: false,
      },
      foreignKeys: [
        {
          columns: ['clinic_id'],
          referencedTable: 'clinics',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['user_id'],
          referencedTable: 'usuarios',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
      ],
      uniqueAndCheckInvariants: [
        'UNIQUE(clinic_id,user_id)',
        'UNIQUE(clinic_id,id)',
        'sin clinic_role_id singular; mantiene estado y authz_version',
      ],
    },
    {
      tableName: 'clinic_membership_roles',
      exportName: 'ClinicMembershipRole',
      modulePath: 'src/organizacion/entities/clinic-membership-role.entity.ts',
      implementationStatus: 'PENDING_NEW_ENTITY',
      primaryKey: {
        columns: ['clinic_id', 'membership_id', 'clinic_role_id'],
        dbType: 'int unsigned',
        composite: true,
      },
      foreignKeys: [
        {
          columns: ['clinic_id', 'membership_id'],
          referencedTable: 'clinic_memberships',
          referencedColumns: ['clinic_id', 'id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['clinic_role_id'],
          referencedTable: 'clinic_roles',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
      ],
      uniqueAndCheckInvariants: [
        'PK compuesta (clinic_id,membership_id,clinic_role_id) int unsigned',
        'FK compuesta (clinic_id,membership_id) -> clinic_memberships(clinic_id,id)',
        "status IN ('active','revoked')",
      ],
    },
    {
      tableName: 'clinic_employees',
      exportName: 'ClinicEmployee',
      modulePath: 'src/organizacion/entities/clinic-employee.entity.ts',
      implementationStatus: 'PENDING_NEW_ENTITY',
      primaryKey: {
        columns: ['id'],
        dbType: 'int unsigned',
        composite: false,
      },
      foreignKeys: [
        {
          columns: ['clinic_id'],
          referencedTable: 'clinics',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['clinic_id', 'membership_id'],
          referencedTable: 'clinic_memberships',
          referencedColumns: ['clinic_id', 'id'],
          dbType: 'int unsigned',
          nullable: true,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['clinic_id', 'persona_id'],
          referencedTable: 'clinic_personas',
          referencedColumns: ['clinic_id', 'id'],
          dbType: 'int unsigned',
          nullable: true,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
      ],
      uniqueAndCheckInvariants: [
        'UNIQUE(clinic_id,employee_code)',
        'UNIQUE(clinic_id,membership_id)',
        'UNIQUE(clinic_id,persona_id)',
        'UNIQUE(clinic_id,id)',
        'FK compuesta (clinic_id,membership_id) a clinic_memberships(clinic_id,id) de la misma clínica',
        'FK compuesta (clinic_id,persona_id) a clinic_personas(clinic_id,id) de la misma clínica (migración 15)',
      ],
    },
    {
      tableName: 'email_verification_tokens',
      exportName: 'EmailVerificationToken',
      modulePath: 'src/identidad/entities/email-verification-token.entity.ts',
      implementationStatus: 'PENDING_NEW_ENTITY',
      primaryKey: {
        columns: ['id'],
        dbType: 'int unsigned',
        composite: false,
      },
      foreignKeys: [
        {
          columns: ['user_id'],
          referencedTable: 'usuarios',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
      ],
      uniqueAndCheckInvariants: [
        'UNIQUE(token_hash) binary(32)',
        'UNIQUE(user_id,purpose,active_slot)',
        'CHECK ((consumed_at IS NULL AND revoked_at IS NULL AND active_slot IS NOT NULL AND active_slot=1) OR ((consumed_at IS NOT NULL OR revoked_at IS NOT NULL) AND active_slot IS NULL))',
        'CHECK (NOT (consumed_at IS NOT NULL AND revoked_at IS NOT NULL))',
        'CHECK (expires_at > created_at)',
      ],
    },
    {
      tableName: 'clinic_invitations',
      exportName: 'ClinicInvitation',
      modulePath: 'src/organizacion/entities/clinic-invitation.entity.ts',
      implementationStatus: 'PENDING_NEW_ENTITY',
      primaryKey: {
        columns: ['id'],
        dbType: 'int unsigned',
        composite: false,
      },
      foreignKeys: [
        {
          columns: ['clinic_id'],
          referencedTable: 'clinics',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['invited_user_id'],
          referencedTable: 'usuarios',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: true,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['invited_by'],
          referencedTable: 'usuarios',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['accepted_by'],
          referencedTable: 'usuarios',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: true,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['revoked_by'],
          referencedTable: 'usuarios',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: true,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
      ],
      uniqueAndCheckInvariants: [
        'UNIQUE(token_hash) binary(32)',
        'UNIQUE(clinic_id,email_normalized,active_slot)',
        'UNIQUE(clinic_id,id)',
        'CHECK pendiente -> active_slot=1 y terminal -> active_slot IS NULL',
        'roles múltiples en clinic_invitation_roles (G08b); sin role_id singular',
      ],
    },
    {
      tableName: 'clinic_invitation_roles',
      exportName: 'ClinicInvitationRole',
      modulePath: 'src/organizacion/entities/clinic-invitation-role.entity.ts',
      implementationStatus: 'PENDING_NEW_ENTITY',
      primaryKey: {
        columns: ['clinic_id', 'invitation_id', 'clinic_role_id'],
        dbType: 'int unsigned',
        composite: true,
      },
      foreignKeys: [
        {
          columns: ['clinic_id', 'invitation_id'],
          referencedTable: 'clinic_invitations',
          referencedColumns: ['clinic_id', 'id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['clinic_role_id'],
          referencedTable: 'clinic_roles',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
      ],
      uniqueAndCheckInvariants: [
        'PK compuesta (clinic_id,invitation_id,clinic_role_id)',
        'FK compuesta (clinic_id,invitation_id) a clinic_invitations(clinic_id,id) de la misma clínica',
        'nunca roles de plataforma',
      ],
    },
    {
      tableName: 'security_events',
      exportName: 'SecurityEvent',
      modulePath: 'src/identidad/entities/security-event.entity.ts',
      implementationStatus: 'PENDING_NEW_ENTITY',
      primaryKey: {
        columns: ['id'],
        dbType: 'int unsigned',
        composite: false,
      },
      foreignKeys: [
        {
          columns: ['actor_user_id'],
          referencedTable: 'usuarios',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: true,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['subject_user_id'],
          referencedTable: 'usuarios',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: true,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['clinic_id'],
          referencedTable: 'clinics',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: true,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['invitation_id'],
          referencedTable: 'clinic_invitations',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: true,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
      ],
      uniqueAndCheckInvariants: [
        'evento mínimo de verificación/invitación/privilegio sin secretos ni correo',
        'append-only: sin updated_at; result IN (success, denied, failed)',
      ],
    },
    // --- B5: entidades de las migraciones >= 09 (se agregan, nunca se renumeran) ---
    {
      tableName: 'clinic_personas',
      exportName: 'ClinicPersona',
      modulePath: 'src/clinica/entities/clinic-persona.entity.ts',
      implementationStatus: 'PENDING_NEW_ENTITY',
      primaryKey: {
        columns: ['id'],
        dbType: 'int unsigned',
        composite: false,
      },
      foreignKeys: [
        {
          columns: ['ciudad_id'],
          referencedTable: 'ciudades',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: true,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['clinic_id'],
          referencedTable: 'clinics',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['created_by'],
          referencedTable: 'usuarios',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
      ],
      uniqueAndCheckInvariants: [
        'UNIQUE(clinic_id,id)',
        'UNIQUE(clinic_id,documento_tipo,documento_numero)',
        'status IN (active, inactive) sin default',
        'documento_tipo y documento_numero juntos o ambos NULL',
        'persona por clínica: la tabla global personas no se modifica (decisión 09/12)',
      ],
    },
    {
      tableName: 'pacientes',
      exportName: 'Paciente',
      modulePath: 'src/clinica/entities/paciente.entity.ts',
      implementationStatus: 'PENDING_NEW_ENTITY',
      primaryKey: {
        columns: ['id'],
        dbType: 'int unsigned',
        composite: false,
      },
      foreignKeys: [
        {
          columns: ['clinic_id'],
          referencedTable: 'clinics',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['clinic_id', 'persona_id'],
          referencedTable: 'clinic_personas',
          referencedColumns: ['clinic_id', 'id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['clinic_id', 'responsable_persona_id'],
          referencedTable: 'clinic_personas',
          referencedColumns: ['clinic_id', 'id'],
          dbType: 'int unsigned',
          nullable: true,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['created_by'],
          referencedTable: 'usuarios',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
      ],
      uniqueAndCheckInvariants: [
        'UNIQUE(clinic_id,id)',
        'UNIQUE(clinic_id,persona_id)',
        'UNIQUE(clinic_id,numero_ficha)',
        'responsable distinto del paciente y con relación',
        'sin cuenta de usuario',
      ],
    },
    {
      tableName: 'profesionales',
      exportName: 'Profesional',
      modulePath: 'src/clinica/entities/profesional.entity.ts',
      implementationStatus: 'PENDING_NEW_ENTITY',
      primaryKey: {
        columns: ['id'],
        dbType: 'int unsigned',
        composite: false,
      },
      foreignKeys: [
        {
          columns: ['clinic_id'],
          referencedTable: 'clinics',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['clinic_id', 'persona_id'],
          referencedTable: 'clinic_personas',
          referencedColumns: ['clinic_id', 'id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['clinic_id', 'membership_id'],
          referencedTable: 'clinic_memberships',
          referencedColumns: ['clinic_id', 'id'],
          dbType: 'int unsigned',
          nullable: true,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['created_by'],
          referencedTable: 'usuarios',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
      ],
      uniqueAndCheckInvariants: [
        'UNIQUE(clinic_id,id)',
        'UNIQUE(clinic_id,persona_id)',
        'UNIQUE(clinic_id,matricula)',
        'UNIQUE(clinic_id,membership_id)',
        'membresía opcional de la misma clínica; la especialidad no concede permisos',
      ],
    },
    {
      tableName: 'turnos',
      exportName: 'Turno',
      modulePath: 'src/clinica/entities/turno.entity.ts',
      implementationStatus: 'PENDING_NEW_ENTITY',
      primaryKey: {
        columns: ['id'],
        dbType: 'int unsigned',
        composite: false,
      },
      foreignKeys: [
        {
          columns: ['clinic_id'],
          referencedTable: 'clinics',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['clinic_id', 'paciente_id'],
          referencedTable: 'pacientes',
          referencedColumns: ['clinic_id', 'id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['clinic_id', 'profesional_id'],
          referencedTable: 'profesionales',
          referencedColumns: ['clinic_id', 'id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['created_by'],
          referencedTable: 'usuarios',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['updated_by'],
          referencedTable: 'usuarios',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: true,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
      ],
      uniqueAndCheckInvariants: [
        'UNIQUE(clinic_id,id)',
        'CHECK (ends_at > starts_at)',
        'status IN (scheduled, confirmed, cancelled, attended, no_show) sin default',
        'cancelled_at solo y siempre con status cancelled',
        'sin superposición por profesional/paciente: servicio con bloqueo FOR UPDATE',
      ],
    },
    {
      tableName: 'clinic_agenda_settings',
      exportName: 'ClinicAgendaSettings',
      modulePath: 'src/clinica/entities/clinic-agenda-settings.entity.ts',
      implementationStatus: 'PENDING_NEW_ENTITY',
      primaryKey: {
        columns: ['clinic_id'],
        dbType: 'int unsigned',
        composite: false,
      },
      foreignKeys: [
        {
          columns: ['clinic_id'],
          referencedTable: 'clinics',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['updated_by'],
          referencedTable: 'usuarios',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: true,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
      ],
      uniqueAndCheckInvariants: [
        'una fila por clínica (PK clinic_id)',
        'CHECK (default_duration_min BETWEEN 5 AND 480)',
        'CHECK (slot_step_min IN (5,10,15,20,30,60))',
        'CHECK (utc_offset_min BETWEEN -720 AND 840)',
      ],
    },
    {
      tableName: 'profesional_horarios',
      exportName: 'ProfesionalHorario',
      modulePath: 'src/clinica/entities/profesional-horario.entity.ts',
      implementationStatus: 'PENDING_NEW_ENTITY',
      primaryKey: {
        columns: ['id'],
        dbType: 'int unsigned',
        composite: false,
      },
      foreignKeys: [
        {
          columns: ['clinic_id'],
          referencedTable: 'clinics',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['clinic_id', 'profesional_id'],
          referencedTable: 'profesionales',
          referencedColumns: ['clinic_id', 'id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['created_by'],
          referencedTable: 'usuarios',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
      ],
      uniqueAndCheckInvariants: [
        'UNIQUE(clinic_id,id)',
        'CHECK (dia_semana BETWEEN 1 AND 7)',
        'CHECK (hora_fin > hora_inicio)',
        'bloques sin superposición por día: servicio con bloqueo de la fila del profesional',
      ],
    },
    {
      tableName: 'paciente_antecedentes',
      exportName: 'PacienteAntecedentes',
      modulePath: 'src/clinica/entities/paciente-antecedentes.entity.ts',
      implementationStatus: 'PENDING_NEW_ENTITY',
      primaryKey: {
        columns: ['id'],
        dbType: 'int unsigned',
        composite: false,
      },
      foreignKeys: [
        {
          columns: ['clinic_id'],
          referencedTable: 'clinics',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['clinic_id', 'paciente_id'],
          referencedTable: 'pacientes',
          referencedColumns: ['clinic_id', 'id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['updated_by'],
          referencedTable: 'usuarios',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
      ],
      uniqueAndCheckInvariants: [
        'UNIQUE(clinic_id,id)',
        'UNIQUE(clinic_id,paciente_id)',
        'CHECK condiciones JSON array (catálogo fijo validado por la API)',
        'dato clínico N5: solo clinic.records.*',
      ],
    },
    {
      tableName: 'consultas',
      exportName: 'Consulta',
      modulePath: 'src/clinica/entities/consulta.entity.ts',
      implementationStatus: 'PENDING_NEW_ENTITY',
      primaryKey: {
        columns: ['id'],
        dbType: 'int unsigned',
        composite: false,
      },
      foreignKeys: [
        {
          columns: ['clinic_id'],
          referencedTable: 'clinics',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['clinic_id', 'paciente_id'],
          referencedTable: 'pacientes',
          referencedColumns: ['clinic_id', 'id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['clinic_id', 'profesional_id'],
          referencedTable: 'profesionales',
          referencedColumns: ['clinic_id', 'id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['clinic_id', 'turno_id'],
          referencedTable: 'turnos',
          referencedColumns: ['clinic_id', 'id'],
          dbType: 'int unsigned',
          nullable: true,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['created_by'],
          referencedTable: 'usuarios',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['updated_by'],
          referencedTable: 'usuarios',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: true,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
      ],
      uniqueAndCheckInvariants: [
        'UNIQUE(clinic_id,id)',
        'UNIQUE(clinic_id,turno_id)',
        'status IN (in_progress, completed, voided) sin default con fechas coherentes',
        'completada inmutable; anulación con motivo; sin borrado físico',
      ],
    },
    {
      tableName: 'dental_finding_types',
      exportName: 'DentalFindingType',
      modulePath: 'src/clinica/entities/dental-finding-type.entity.ts',
      implementationStatus: 'PENDING_NEW_ENTITY',
      primaryKey: {
        columns: ['id'],
        dbType: 'int unsigned',
        composite: false,
      },
      foreignKeys: [],
      uniqueAndCheckInvariants: [
        'UNIQUE(code)',
        'CHECK applies_to IN (tooth, surface, both)',
        'CHECK category IN (condition, restoration, absence, prosthesis, other)',
        'CHECK color #RRGGBB',
        'catálogo global extensible (sin clinic_id)',
      ],
    },
    {
      tableName: 'odontogramas',
      exportName: 'Odontograma',
      modulePath: 'src/clinica/entities/odontograma.entity.ts',
      implementationStatus: 'PENDING_NEW_ENTITY',
      primaryKey: {
        columns: ['id'],
        dbType: 'int unsigned',
        composite: false,
      },
      foreignKeys: [
        {
          columns: ['clinic_id'],
          referencedTable: 'clinics',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['clinic_id', 'paciente_id'],
          referencedTable: 'pacientes',
          referencedColumns: ['clinic_id', 'id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['updated_by'],
          referencedTable: 'usuarios',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
      ],
      uniqueAndCheckInvariants: [
        'UNIQUE(clinic_id,id)',
        'UNIQUE(clinic_id,paciente_id)',
        'CHECK denticion IN (permanente, temporal, mixta)',
        'fila bloqueada FOR UPDATE en toda escritura (concurrencia)',
      ],
    },
    {
      tableName: 'odontograma_registros',
      exportName: 'OdontogramaRegistro',
      modulePath: 'src/clinica/entities/odontograma-registro.entity.ts',
      implementationStatus: 'PENDING_NEW_ENTITY',
      primaryKey: {
        columns: ['id'],
        dbType: 'int unsigned',
        composite: false,
      },
      foreignKeys: [
        {
          columns: ['clinic_id'],
          referencedTable: 'clinics',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['clinic_id', 'paciente_id'],
          referencedTable: 'pacientes',
          referencedColumns: ['clinic_id', 'id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['finding_type_id'],
          referencedTable: 'dental_finding_types',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['clinic_id', 'profesional_id'],
          referencedTable: 'profesionales',
          referencedColumns: ['clinic_id', 'id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['clinic_id', 'consulta_id'],
          referencedTable: 'consultas',
          referencedColumns: ['clinic_id', 'id'],
          dbType: 'int unsigned',
          nullable: true,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['clinic_id', 'superseded_by_id'],
          referencedTable: 'odontograma_registros',
          referencedColumns: ['clinic_id', 'id'],
          dbType: 'int unsigned',
          nullable: true,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['created_by'],
          referencedTable: 'usuarios',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['cerrado_by'],
          referencedTable: 'usuarios',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: true,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
      ],
      uniqueAndCheckInvariants: [
        'UNIQUE(clinic_id,id)',
        'CHECK pieza FDI (11-48 permanentes, 51-85 temporales)',
        'CHECK superficie IN (O, M, D, V, L)',
        'CHECK estado IN (active, superseded, corrected) con cierre coherente',
        'historial append-only: corrección con motivo, sin borrado ni sobrescritura',
      ],
    },
    {
      tableName: 'procedure_catalog',
      exportName: 'ProcedureCatalog',
      modulePath: 'src/clinica/entities/procedure-catalog.entity.ts',
      implementationStatus: 'PENDING_NEW_ENTITY',
      primaryKey: {
        columns: ['id'],
        dbType: 'int unsigned',
        composite: false,
      },
      foreignKeys: [
        {
          columns: ['result_finding_type_id'],
          referencedTable: 'dental_finding_types',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: true,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
      ],
      uniqueAndCheckInvariants: [
        'UNIQUE(code)',
        'CHECK requires IN (none, tooth, surface)',
        'precio sugerido PYG entero',
        'catálogo global extensible (sin clinic_id)',
      ],
    },
    {
      tableName: 'diagnosticos',
      exportName: 'Diagnostico',
      modulePath: 'src/clinica/entities/diagnostico.entity.ts',
      implementationStatus: 'PENDING_NEW_ENTITY',
      primaryKey: {
        columns: ['id'],
        dbType: 'int unsigned',
        composite: false,
      },
      foreignKeys: [
        {
          columns: ['clinic_id'],
          referencedTable: 'clinics',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['clinic_id', 'paciente_id'],
          referencedTable: 'pacientes',
          referencedColumns: ['clinic_id', 'id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['clinic_id', 'profesional_id'],
          referencedTable: 'profesionales',
          referencedColumns: ['clinic_id', 'id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['clinic_id', 'consulta_id'],
          referencedTable: 'consultas',
          referencedColumns: ['clinic_id', 'id'],
          dbType: 'int unsigned',
          nullable: true,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['clinic_id', 'odontograma_registro_id'],
          referencedTable: 'odontograma_registros',
          referencedColumns: ['clinic_id', 'id'],
          dbType: 'int unsigned',
          nullable: true,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['created_by'],
          referencedTable: 'usuarios',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
      ],
      uniqueAndCheckInvariants: [
        'UNIQUE(clinic_id,id)',
        'CHECK pieza FDI / superficie solo con pieza',
        'CHECK status IN (active, resolved, voided); anulado con motivo',
        'dato clínico N5: solo clinic.records.*',
      ],
    },
    {
      tableName: 'planes_tratamiento',
      exportName: 'PlanTratamiento',
      modulePath: 'src/clinica/entities/plan-tratamiento.entity.ts',
      implementationStatus: 'PENDING_NEW_ENTITY',
      primaryKey: {
        columns: ['id'],
        dbType: 'int unsigned',
        composite: false,
      },
      foreignKeys: [
        {
          columns: ['clinic_id'],
          referencedTable: 'clinics',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['clinic_id', 'paciente_id'],
          referencedTable: 'pacientes',
          referencedColumns: ['clinic_id', 'id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['clinic_id', 'profesional_id'],
          referencedTable: 'profesionales',
          referencedColumns: ['clinic_id', 'id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['created_by'],
          referencedTable: 'usuarios',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['updated_by'],
          referencedTable: 'usuarios',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: true,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
      ],
      uniqueAndCheckInvariants: [
        'UNIQUE(clinic_id,id)',
        'CHECK status IN (draft, proposed, accepted, rejected, in_progress, completed, cancelled)',
        'CHECK moneda = PYG',
        'CHECK total = subtotal - descuento, descuento <= subtotal; descuento con motivo',
        'presupuesto clínico, no facturación',
      ],
    },
    {
      tableName: 'plan_items',
      exportName: 'PlanItem',
      modulePath: 'src/clinica/entities/plan-item.entity.ts',
      implementationStatus: 'PENDING_NEW_ENTITY',
      primaryKey: {
        columns: ['id'],
        dbType: 'int unsigned',
        composite: false,
      },
      foreignKeys: [
        {
          columns: ['clinic_id'],
          referencedTable: 'clinics',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['clinic_id', 'plan_id'],
          referencedTable: 'planes_tratamiento',
          referencedColumns: ['clinic_id', 'id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['clinic_id', 'clinic_procedure_id'],
          referencedTable: 'clinic_procedures',
          referencedColumns: ['clinic_id', 'id'],
          dbType: 'int unsigned',
          nullable: true,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['procedure_id'],
          referencedTable: 'procedure_catalog',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: true,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['clinic_id', 'diagnostico_id'],
          referencedTable: 'diagnosticos',
          referencedColumns: ['clinic_id', 'id'],
          dbType: 'int unsigned',
          nullable: true,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['clinic_id', 'turno_id'],
          referencedTable: 'turnos',
          referencedColumns: ['clinic_id', 'id'],
          dbType: 'int unsigned',
          nullable: true,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['clinic_id', 'consulta_id'],
          referencedTable: 'consultas',
          referencedColumns: ['clinic_id', 'id'],
          dbType: 'int unsigned',
          nullable: true,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['clinic_id', 'profesional_id'],
          referencedTable: 'profesionales',
          referencedColumns: ['clinic_id', 'id'],
          dbType: 'int unsigned',
          nullable: true,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['clinic_id', 'odontograma_registro_id'],
          referencedTable: 'odontograma_registros',
          referencedColumns: ['clinic_id', 'id'],
          dbType: 'int unsigned',
          nullable: true,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['created_by'],
          referencedTable: 'usuarios',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['updated_by'],
          referencedTable: 'usuarios',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: true,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
      ],
      uniqueAndCheckInvariants: [
        'UNIQUE(clinic_id,id)',
        'CHECK subtotal = precio_unitario * cantidad, cantidad >= 1',
        'CHECK status IN (pending, scheduled, in_progress, done, cancelled)',
        'realizado exige fecha y profesional; cancelado exige motivo',
      ],
    },
    {
      tableName: 'plan_versiones',
      exportName: 'PlanVersion',
      modulePath: 'src/clinica/entities/plan-version.entity.ts',
      implementationStatus: 'PENDING_NEW_ENTITY',
      primaryKey: {
        columns: ['id'],
        dbType: 'int unsigned',
        composite: false,
      },
      foreignKeys: [
        {
          columns: ['clinic_id'],
          referencedTable: 'clinics',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['clinic_id', 'plan_id'],
          referencedTable: 'planes_tratamiento',
          referencedColumns: ['clinic_id', 'id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        {
          columns: ['created_by'],
          referencedTable: 'usuarios',
          referencedColumns: ['id'],
          dbType: 'int unsigned',
          nullable: false,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
      ],
      uniqueAndCheckInvariants: [
        'UNIQUE(clinic_id,id)',
        'UNIQUE(clinic_id,plan_id,version)',
        'CHECK evento IN (proposed, accepted, rejected, modified, cancelled, completed)',
        'CHECK JSON_VALID(snapshot); append-only',
      ],
    },
  ]);

export const EXPECTED_BASELINE_MIGRATIONS: readonly ExpectedMigrationDescriptor[] =
  deepFreeze([
    {
      order: 1,
      versionTimestamp: '1800000000001',
      baseName: 'IdentityLegacyBaseline',
      className: 'IdentityLegacyBaseline1800000000001',
      fileName: '1800000000001-IdentityLegacyBaseline.ts',
      modulePath:
        'src/database/migrations/1800000000001-IdentityLegacyBaseline.ts',
      dependsOnOrders: [],
      status: 'PENDING_IMPLEMENTATION',
      scopeSummary:
        'paises, departamentos, ciudades, tipos_documento, personas, persona_documentos, roles, usuarios y refresh/reset vacíos compatibles',
    },
    {
      order: 2,
      versionTimestamp: '1800000000002',
      baseName: 'AccountAndGeographicKeys',
      className: 'AccountAndGeographicKeys1800000000002',
      fileName: '1800000000002-AccountAndGeographicKeys.ts',
      modulePath:
        'src/database/migrations/1800000000002-AccountAndGeographicKeys.ts',
      dependsOnOrders: [1],
      status: 'PENDING_IMPLEMENTATION',
      scopeSummary:
        'account_status/email_verified_at/versiones/email_normalized, rol_id nullable, claves geográficas y tipo capital con CHECKs',
    },
    {
      order: 3,
      versionTimestamp: '1800000000003',
      baseName: 'EmailVerification',
      className: 'EmailVerification1800000000003',
      fileName: '1800000000003-EmailVerification.ts',
      modulePath: 'src/database/migrations/1800000000003-EmailVerification.ts',
      dependsOnOrders: [2],
      status: 'PENDING_IMPLEMENTATION',
      scopeSummary:
        'email_verification_tokens con hash binary(32), active_slot y restricciones CHECK/UNIQUE',
    },
    {
      order: 4,
      versionTimestamp: '1800000000004',
      baseName: 'PlatformRoles',
      className: 'PlatformRoles1800000000004',
      fileName: '1800000000004-PlatformRoles.ts',
      modulePath: 'src/database/migrations/1800000000004-PlatformRoles.ts',
      dependsOnOrders: [2],
      status: 'PENDING_IMPLEMENTATION',
      scopeSummary:
        'platform_roles y user_platform_roles con FK RESTRICT y UNIQUE(user_id,role_id)',
    },
    {
      order: 5,
      versionTimestamp: '1800000000005',
      baseName: 'ClinicsAndRoles',
      className: 'ClinicsAndRoles1800000000005',
      fileName: '1800000000005-ClinicsAndRoles.ts',
      modulePath: 'src/database/migrations/1800000000005-ClinicsAndRoles.ts',
      dependsOnOrders: [2],
      status: 'PENDING_IMPLEMENTATION',
      scopeSummary:
        'clinics, clinic_roles, clinic_permissions y clinic_role_permissions',
    },
    {
      order: 6,
      versionTimestamp: '1800000000006',
      baseName: 'MembershipsAndEmployees',
      className: 'MembershipsAndEmployees1800000000006',
      fileName: '1800000000006-MembershipsAndEmployees.ts',
      modulePath:
        'src/database/migrations/1800000000006-MembershipsAndEmployees.ts',
      dependsOnOrders: [4, 5],
      status: 'PENDING_IMPLEMENTATION',
      scopeSummary:
        'clinic_memberships, junction multirrol clinic_membership_roles y clinic_employees con FK compuesta (clinic_id,membership_id)',
    },
    {
      order: 7,
      versionTimestamp: '1800000000007',
      baseName: 'InvitationsAndEvents',
      className: 'InvitationsAndEvents1800000000007',
      fileName: '1800000000007-InvitationsAndEvents.ts',
      modulePath:
        'src/database/migrations/1800000000007-InvitationsAndEvents.ts',
      dependsOnOrders: [3, 4, 5, 6],
      status: 'PENDING_IMPLEMENTATION',
      scopeSummary:
        'clinic_invitations con active_slot, junction multirrol clinic_invitation_roles (G08b) y security_events mínimos append-only (G08a)',
    },
    {
      order: 8,
      versionTimestamp: '1800000000008',
      baseName: 'HashedAuthTokens',
      className: 'HashedAuthTokens1800000000008',
      fileName: '1800000000008-HashedAuthTokens.ts',
      modulePath: 'src/database/migrations/1800000000008-HashedAuthTokens.ts',
      dependsOnOrders: [1],
      status: 'PENDING_IMPLEMENTATION',
      scopeSummary:
        'reemplazo de columnas plaintext en refresh_tokens y password_reset_tokens por token_hash binary(32) y FK RESTRICT',
    },
    // --- B5: migraciones >= 09, agregadas al final sin renumerar 01..08 ---
    {
      order: 9,
      versionTimestamp: '1800000000009',
      baseName: 'ClinicPersonasPatientsProfessionals',
      className: 'ClinicPersonasPatientsProfessionals1800000000009',
      fileName: '1800000000009-ClinicPersonasPatientsProfessionals.ts',
      modulePath:
        'src/database/migrations/1800000000009-ClinicPersonasPatientsProfessionals.ts',
      dependsOnOrders: [2, 5, 6],
      status: 'PENDING_IMPLEMENTATION',
      scopeSummary:
        'clinic_personas (persona por clínica), pacientes y profesionales con FKs compuestas (clinic_id, persona_id) y membership_id opcional',
    },
    {
      order: 10,
      versionTimestamp: '1800000000010',
      baseName: 'Appointments',
      className: 'Appointments1800000000010',
      fileName: '1800000000010-Appointments.ts',
      modulePath: 'src/database/migrations/1800000000010-Appointments.ts',
      dependsOnOrders: [9],
      status: 'PENDING_IMPLEMENTATION',
      scopeSummary:
        'turnos UTC con FKs compuestas a pacientes y profesionales de la misma clínica y estados con CHECK',
    },
    {
      order: 11,
      versionTimestamp: '1800000000011',
      baseName: 'AgendaSchedules',
      className: 'AgendaSchedules1800000000011',
      fileName: '1800000000011-AgendaSchedules.ts',
      modulePath: 'src/database/migrations/1800000000011-AgendaSchedules.ts',
      dependsOnOrders: [9],
      status: 'PENDING_IMPLEMENTATION',
      scopeSummary:
        'clinic_agenda_settings (duración, paso y desplazamiento UTC por clínica) y profesional_horarios (bloques semanales por profesional, FK compuesta)',
    },
    {
      order: 12,
      versionTimestamp: '1800000000012',
      baseName: 'ClinicalRecords',
      className: 'ClinicalRecords1800000000012',
      fileName: '1800000000012-ClinicalRecords.ts',
      modulePath: 'src/database/migrations/1800000000012-ClinicalRecords.ts',
      dependsOnOrders: [9, 10],
      status: 'PENDING_IMPLEMENTATION',
      scopeSummary:
        'ficha clínica etapa 1: paciente_antecedentes (uno por paciente) y consultas (profesional responsable, turno opcional, estados) con FKs compuestas',
    },
    {
      order: 13,
      versionTimestamp: '1800000000013',
      baseName: 'Odontogram',
      className: 'Odontogram1800000000013',
      fileName: '1800000000013-Odontogram.ts',
      modulePath: 'src/database/migrations/1800000000013-Odontogram.ts',
      dependsOnOrders: [9, 12],
      status: 'PENDING_IMPLEMENTATION',
      scopeSummary:
        'odontograma: dental_finding_types (catálogo), odontogramas (uno por paciente, dentición) y odontograma_registros (historial por pieza FDI y superficie, append-only) con FKs compuestas',
    },
    {
      order: 14,
      versionTimestamp: '1800000000014',
      baseName: 'Treatments',
      className: 'Treatments1800000000014',
      fileName: '1800000000014-Treatments.ts',
      modulePath: 'src/database/migrations/1800000000014-Treatments.ts',
      dependsOnOrders: [10, 12, 13],
      status: 'PENDING_IMPLEMENTATION',
      scopeSummary:
        'tratamientos: procedure_catalog, diagnosticos, planes_tratamiento (presupuesto PYG con versiones), plan_items (etapas, estados, turno/consulta) y plan_versiones con FKs compuestas',
    },
    {
      order: 15,
      versionTimestamp: '1800000000015',
      baseName: 'ClinicEmployeesPersona',
      className: 'ClinicEmployeesPersona1800000000015',
      fileName: '1800000000015-ClinicEmployeesPersona.ts',
      modulePath:
        'src/database/migrations/1800000000015-ClinicEmployeesPersona.ts',
      dependsOnOrders: [6, 9],
      status: 'PENDING_IMPLEMENTATION',
      scopeSummary:
        'vincula clinic_employees.persona_id (NULL) con clinic_personas mediante UNIQUE(clinic_id, persona_id) y FK compuesta RESTRICT',
    },
    {
      order: 16,
      versionTimestamp: '1800000000016',
      baseName: 'ReceptionistRole',
      className: 'ReceptionistRole1800000000016',
      fileName: '1800000000016-ReceptionistRole.ts',
      modulePath: 'src/database/migrations/1800000000016-ReceptionistRole.ts',
      dependsOnOrders: [5],
      status: 'PENDING_IMPLEMENTATION',
      scopeSummary:
        'agrega el rol operativo receptionist con permisos mínimos (pacientes, agenda, lectura de profesionales; sin historia clínica ni administración de roles)',
    },
    {
      order: 17,
      versionTimestamp: '1800000000018',
      baseName: 'ClinicProcedures',
      className: 'ClinicProcedures1800000000018',
      fileName: '1800000000018-ClinicProcedures.ts',
      modulePath: 'src/database/migrations/1800000000018-ClinicProcedures.ts',
      dependsOnOrders: [5, 13, 14, 16],
      status: 'PENDING_IMPLEMENTATION',
      scopeSummary:
        'catálogo de procedimientos y precios propios por clínica (clinic_procedures) con permisos granulares clinic.catalog.read/write; reserva timestamp 1800000000017 para clinic_personas.ciudad_id',
    },
    {
      order: 18,
      versionTimestamp: '1800000000019',
      baseName: 'ClinicalAreas',
      className: 'ClinicalAreas1800000000019',
      fileName: '1800000000019-ClinicalAreas.ts',
      modulePath: 'src/database/migrations/1800000000019-ClinicalAreas.ts',
      dependsOnOrders: [5, 17],
      status: 'PENDING_IMPLEMENTATION',
      scopeSummary: 'áreas clínicas y navegación por permiso',
    },
    {
      order: 19,
      versionTimestamp: '1800000000020',
      baseName: 'ClinicalCity',
      className: 'ClinicalCity1800000000020',
      fileName: '1800000000020-ClinicalCity.ts',
      modulePath: 'src/database/migrations/1800000000020-ClinicalCity.ts',
      dependsOnOrders: [2, 9],
      status: 'PENDING_IMPLEMENTATION',
      scopeSummary:
        'Ciudad normalizada sin sobrescribir ubicaciones históricas',
    },
    {
      order: 20,
      versionTimestamp: '1800000000021',
      baseName: 'PlanProcedureSources',
      className: 'PlanProcedureSources1800000000021',
      fileName: '1800000000021-PlanProcedureSources.ts',
      modulePath:
        'src/database/migrations/1800000000021-PlanProcedureSources.ts',
      dependsOnOrders: [14, 17],
      status: 'PENDING_IMPLEMENTATION',
      scopeSummary: 'Origen global o privado e historial del procedimiento',
    },
    {
      order: 21,
      versionTimestamp: '1800000000022',
      baseName: 'Periodontogram',
      className: 'Periodontogram1800000000022',
      fileName: '1800000000022-Periodontogram.ts',
      modulePath: 'src/database/migrations/1800000000022-Periodontogram.ts',
      dependsOnOrders: [9, 12, 16, 18],
      status: 'PENDING_IMPLEMENTATION',
      scopeSummary:
        'periodontograma propio (evaluaciones, piezas y seis sitios), permisos clinic.periodontogram.* y menús de Odontología',
    },
  ]);

export const DECLARATIVE_BASELINE_MANIFEST: DeclarativeBaselineManifest =
  deepFreeze({
    status: BASELINE_REGISTRY_STATUS,
    isExecutable: false,
    incompleteReasons: BASELINE_INCOMPLETE_REASONS,
    entities: EXPECTED_BASELINE_ENTITIES,
    migrations: EXPECTED_BASELINE_MIGRATIONS,
  });

export function getDeclarativeBaselineManifest(): DeclarativeBaselineManifest {
  if (arguments.length > 0) {
    throw new Error(
      'El manifiesto declarativo es cerrado y versionado; no acepta overrides, flags ni parámetros del caller.',
    );
  }

  return DECLARATIVE_BASELINE_MANIFEST;
}

/**
 * El registro ejecutable permanece indisponible (fail-closed) hasta que las
 * entidades y las ocho migraciones reales sean implementadas y revisadas en
 * G02–G09 y el mecanismo UTC de pool quede resuelto.
 */
export function getExecutableBaselineRegistry(
  ..._rejectedCallerArgs: readonly unknown[]
): ExecutableBaselineRegistry {
  void _rejectedCallerArgs;
  const reasons = Object.values(BASELINE_INCOMPLETE_REASONS).join(', ');
  throw new Error(
    `Registro ejecutable indisponible (status=${BASELINE_REGISTRY_STATUS}): ${reasons}. Prohibido desbloquear por parámetros del caller o stubs.`,
  );
}
