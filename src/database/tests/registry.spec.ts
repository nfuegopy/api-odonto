import { ALLOWED_LOCAL_HOST, ALLOWED_LOCAL_PORT } from '../assert-local-target';
import {
  BASELINE_INCOMPLETE_REASONS,
  BASELINE_REGISTRY_STATUS,
  DECLARATIVE_BASELINE_MANIFEST,
  EXPECTED_BASELINE_ENTITIES,
  EXPECTED_BASELINE_MIGRATIONS,
  getDeclarativeBaselineManifest,
  getExecutableBaselineRegistry,
} from '../baseline.registry';
import {
  createLocalDataSource,
  type LocalDataSourceConfigInput,
} from '../data-source';

describe('OD-006-G01-M1 — Manifiesto declarativo cerrado e integración parcial INCOMPLETE', () => {
  it('declara estado cerrado INCOMPLETE con las cuatro causas constantes explícitas', () => {
    const manifest = getDeclarativeBaselineManifest();

    expect(BASELINE_REGISTRY_STATUS).toBe('INCOMPLETE');
    expect(manifest.status).toBe('INCOMPLETE');
    expect(manifest.isExecutable).toBe(false);
    expect(manifest.incompleteReasons).toEqual({
      PENDING_ENTITIES:
        'ENTITIES_NEW_AND_ADAPTED_PENDING_IMPLEMENTATION_AND_REVIEW',
      PENDING_MIGRATIONS:
        'EIGHT_ORDERED_MIGRATIONS_PENDING_IMPLEMENTATION_AND_REVIEW',
      PENDING_METADATA_AND_DDL_VALIDATION:
        'FINAL_METADATA_AND_DDL_VALIDATION_PENDING',
      UNRESOLVED_UTC_POOL_SESSION: 'UTC_POOL_SESSION_ENFORCEMENT_UNRESOLVED',
    });
  });

  it('exporta el inventario exacto de 22 entidades sin duplicados, con PK/FK int unsigned e invariantes multirrol/active_slot/empleado', () => {
    expect(EXPECTED_BASELINE_ENTITIES).toHaveLength(39); // 23 de M1 + 16 de B5 (09..14)

    const tableNames = EXPECTED_BASELINE_ENTITIES.map((e) => e.tableName);
    const exportNames = EXPECTED_BASELINE_ENTITIES.map((e) => e.exportName);
    const modulePaths = EXPECTED_BASELINE_ENTITIES.map((e) => e.modulePath);

    expect(new Set(tableNames).size).toBe(EXPECTED_BASELINE_ENTITIES.length);
    expect(new Set(exportNames).size).toBe(EXPECTED_BASELINE_ENTITIES.length);
    expect(new Set(modulePaths).size).toBe(EXPECTED_BASELINE_ENTITIES.length);

    for (const entity of EXPECTED_BASELINE_ENTITIES) {
      expect(entity.primaryKey.dbType).toBe('int unsigned');
      expect(entity.primaryKey.columns.length).toBeGreaterThan(0);
      expect(entity.modulePath).toMatch(/^src\/.+\.entity\.ts$/);
      expect(entity.modulePath).not.toContain('*');

      for (const fk of entity.foreignKeys) {
        expect(fk.dbType).toBe('int unsigned');
        expect(fk.columns.length).toBe(fk.referencedColumns.length);
      }
    }

    const membership = EXPECTED_BASELINE_ENTITIES.find(
      (e) => e.tableName === 'clinic_memberships',
    );
    expect(membership?.exportName).toBe('ClinicMembership');
    expect(membership?.uniqueAndCheckInvariants).toEqual(
      expect.arrayContaining([
        'UNIQUE(clinic_id,user_id)',
        'UNIQUE(clinic_id,id)',
      ]),
    );

    const junction = EXPECTED_BASELINE_ENTITIES.find(
      (e) => e.tableName === 'clinic_membership_roles',
    );
    expect(junction?.exportName).toBe('ClinicMembershipRole');
    expect(junction?.primaryKey).toEqual({
      columns: ['clinic_id', 'membership_id', 'clinic_role_id'],
      dbType: 'int unsigned',
      composite: true,
    });
    expect(junction?.foreignKeys).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          columns: ['clinic_id', 'membership_id'],
          referencedTable: 'clinic_memberships',
          referencedColumns: ['clinic_id', 'id'],
          dbType: 'int unsigned',
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        }),
      ]),
    );

    const employee = EXPECTED_BASELINE_ENTITIES.find(
      (e) => e.tableName === 'clinic_employees',
    );
    expect(employee?.exportName).toBe('ClinicEmployee');
    expect(employee?.foreignKeys).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          columns: ['clinic_id', 'membership_id'],
          referencedTable: 'clinic_memberships',
          referencedColumns: ['clinic_id', 'id'],
          dbType: 'int unsigned',
          nullable: true,
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        }),
      ]),
    );

    const emailToken = EXPECTED_BASELINE_ENTITIES.find(
      (e) => e.tableName === 'email_verification_tokens',
    );
    expect(emailToken?.exportName).toBe('EmailVerificationToken');
    expect(emailToken?.uniqueAndCheckInvariants).toEqual(
      expect.arrayContaining([
        'UNIQUE(user_id,purpose,active_slot)',
        'CHECK ((consumed_at IS NULL AND revoked_at IS NULL AND active_slot IS NOT NULL AND active_slot=1) OR ((consumed_at IS NOT NULL OR revoked_at IS NOT NULL) AND active_slot IS NULL))',
      ]),
    );
  });

  it('exporta las migraciones 01..08 de M1 y las 09..16 + 18 agregadas por B5/identidad/recepción/catálogo, en orden, con rutas y nombres exactos', () => {
    expect(EXPECTED_BASELINE_MIGRATIONS).toHaveLength(21);
    expect(EXPECTED_BASELINE_MIGRATIONS.map((m) => m.order)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20,
      21,
    ]);

    expect(EXPECTED_BASELINE_MIGRATIONS.map((m) => m.fileName)).toEqual([
      '1800000000001-IdentityLegacyBaseline.ts',
      '1800000000002-AccountAndGeographicKeys.ts',
      '1800000000003-EmailVerification.ts',
      '1800000000004-PlatformRoles.ts',
      '1800000000005-ClinicsAndRoles.ts',
      '1800000000006-MembershipsAndEmployees.ts',
      '1800000000007-InvitationsAndEvents.ts',
      '1800000000008-HashedAuthTokens.ts',
      '1800000000009-ClinicPersonasPatientsProfessionals.ts',
      '1800000000010-Appointments.ts',
      '1800000000011-AgendaSchedules.ts',
      '1800000000012-ClinicalRecords.ts',
      '1800000000013-Odontogram.ts',
      '1800000000014-Treatments.ts',
      '1800000000015-ClinicEmployeesPersona.ts',
      '1800000000016-ReceptionistRole.ts',
      '1800000000018-ClinicProcedures.ts',
      '1800000000019-ClinicalAreas.ts',
      '1800000000020-ClinicalCity.ts',
      '1800000000021-PlanProcedureSources.ts',
      '1800000000022-Periodontogram.ts',
    ]);
    // B5: cada migración nueva depende solo de órdenes anteriores.
    for (const m of EXPECTED_BASELINE_MIGRATIONS)
      for (const d of m.dependsOnOrders) expect(d).toBeLessThan(m.order);

    const classNames = EXPECTED_BASELINE_MIGRATIONS.map((m) => m.className);
    const modulePaths = EXPECTED_BASELINE_MIGRATIONS.map((m) => m.modulePath);
    expect(new Set(classNames).size).toBe(21);
    expect(new Set(modulePaths).size).toBe(21);

    for (const migration of EXPECTED_BASELINE_MIGRATIONS) {
      expect(migration.status).toBe('PENDING_IMPLEMENTATION');
      expect(migration.modulePath).toBe(
        `src/database/migrations/${migration.fileName}`,
      );
    }
  });

  it('aplica freeze profundo a descriptores y arreglos anidados impidiendo mutaciones en runtime', () => {
    expect(Object.isFrozen(DECLARATIVE_BASELINE_MANIFEST)).toBe(true);
    expect(Object.isFrozen(BASELINE_INCOMPLETE_REASONS)).toBe(true);
    expect(Object.isFrozen(EXPECTED_BASELINE_ENTITIES)).toBe(true);
    expect(Object.isFrozen(EXPECTED_BASELINE_MIGRATIONS)).toBe(true);

    const firstEntity = EXPECTED_BASELINE_ENTITIES[1];
    expect(Object.isFrozen(firstEntity)).toBe(true);
    expect(Object.isFrozen(firstEntity.primaryKey)).toBe(true);
    expect(Object.isFrozen(firstEntity.primaryKey.columns)).toBe(true);
    expect(Object.isFrozen(firstEntity.foreignKeys)).toBe(true);
    expect(Object.isFrozen(firstEntity.foreignKeys[0])).toBe(true);
    expect(Object.isFrozen(firstEntity.foreignKeys[0].columns)).toBe(true);
    expect(Object.isFrozen(firstEntity.uniqueAndCheckInvariants)).toBe(true);

    const sixthMigration = EXPECTED_BASELINE_MIGRATIONS[5];
    expect(Object.isFrozen(sixthMigration)).toBe(true);
    expect(Object.isFrozen(sixthMigration.dependsOnOrders)).toBe(true);

    expect(() => {
      (EXPECTED_BASELINE_ENTITIES as unknown as unknown[]).push({});
    }).toThrow(TypeError);

    expect(() => {
      (firstEntity.primaryKey.columns as unknown as string[]).push('hack');
    }).toThrow(TypeError);

    expect(() => {
      (firstEntity.foreignKeys[0].columns as unknown as string[]).push('hack');
    }).toThrow(TypeError);

    expect(() => {
      (sixthMigration.dependsOnOrders as unknown as number[]).push(99);
    }).toThrow(TypeError);
  });

  it('rechaza overrides del caller, bloquea getExecutableBaselineRegistry siempre y mantiene createLocalDataSource bloqueado', () => {
    expect(() =>
      (getDeclarativeBaselineManifest as unknown as (arg: unknown) => unknown)({
        status: 'COMPLETE',
      }),
    ).toThrow(/no acepta overrides/i);

    expect(() => getExecutableBaselineRegistry()).toThrow(
      /Registro ejecutable indisponible \(status=INCOMPLETE\)/i,
    );

    expect(() =>
      getExecutableBaselineRegistry({
        forceUnlock: true,
        status: 'COMPLETE',
        entities: EXPECTED_BASELINE_ENTITIES.map((e) => e.exportName),
        migrations: EXPECTED_BASELINE_MIGRATIONS.map((m) => m.className),
      }),
    ).toThrow(/Registro ejecutable indisponible \(status=INCOMPLETE\)/i);

    expect(() =>
      createLocalDataSource({
        mode: 'test',
        host: ALLOWED_LOCAL_HOST,
        port: ALLOWED_LOCAL_PORT,
        database: 'odontologia_api_test',
        username: 'odonto_local_runner',
        password: 'ClaveTemporalTest#2026!',
        entities:
          EXPECTED_BASELINE_ENTITIES as unknown as LocalDataSourceConfigInput['entities'],
        migrations:
          EXPECTED_BASELINE_MIGRATIONS as unknown as LocalDataSourceConfigInput['migrations'],
      }),
    ).toThrow();
  });
});
