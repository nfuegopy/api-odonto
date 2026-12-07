import { existsSync } from 'fs';
import { resolve } from 'path';
import { DataSource, type QueryRunner } from 'typeorm';
import {
  CLINIC_INVITATIONS_CREATE_SQL,
  CLINIC_INVITATION_ROLES_CREATE_SQL,
  INVITATIONS_AND_EVENTS_CREATE_ORDER,
  INVITATIONS_AND_EVENTS_DROP_ORDER,
  INVITATIONS_AND_EVENTS_EMPTY_PREFLIGHTS,
  INVITATIONS_DEPENDENCIES_PREFLIGHT_SQL,
  INVITATIONS_TABLES_EXIST_PREFLIGHT_SQL,
  InvitationsAndEvents1800000000007,
  SECURITY_EVENTS_CREATE_SQL,
} from '../migrations/1800000000007-InvitationsAndEvents';
import { ClinicInvitation } from '../../organizacion/entities/clinic-invitation.entity';
import { ClinicInvitationRole } from '../../organizacion/entities/clinic-invitation-role.entity';
import { SecurityEvent } from '../../identidad/entities/security-event.entity';
import {
  EXPECTED_BASELINE_ENTITIES,
  EXPECTED_BASELINE_MIGRATIONS,
} from '../baseline.registry';

const API_ROOT = resolve(__dirname, '..', '..', '..');
const ALL_SQL = INVITATIONS_AND_EVENTS_CREATE_ORDER.join('\n');

/** Columnas "nombre tipo NULL|NOT NULL" declaradas en un CREATE TABLE. */
function ddlColumns(
  sql: string,
): Record<string, { type: string; nullable: boolean }> {
  const out: Record<string, { type: string; nullable: boolean }> = {};
  for (const line of sql.split('\n')) {
    const m =
      /^\s+`(\w+)` (\w+(?:\(\d+\))?(?: unsigned)?)(?: CHARACTER SET \w+ COLLATE \w+)? (NOT NULL|NULL)/.exec(
        line,
      );
    if (m) out[m[1]] = { type: m[2], nullable: m[3] === 'NULL' };
  }
  return out;
}

describe('OD-006-G08 — migración 07 (DDL)', () => {
  it('crea exactamente las tres tablas, en orden de FKs, y las elimina en orden inverso', () => {
    expect(
      INVITATIONS_AND_EVENTS_CREATE_ORDER.map(
        (s) => /CREATE TABLE `(\w+)`/.exec(s)?.[1],
      ),
    ).toEqual([
      'clinic_invitations',
      'clinic_invitation_roles',
      'security_events',
    ]);
    expect(INVITATIONS_AND_EVENTS_DROP_ORDER).toEqual([
      'DROP TABLE `security_events`',
      'DROP TABLE `clinic_invitation_roles`',
      'DROP TABLE `clinic_invitations`',
    ]);
  });

  it('sin DML, sin cascadas ni SET NULL, sin desactivar FKs y CHECK deterministas', () => {
    expect(ALL_SQL).not.toMatch(/^\s*(INSERT|UPDATE|DELETE|REPLACE)\b/im);
    expect(ALL_SQL).not.toMatch(/CASCADE|SET NULL|FOREIGN_KEY_CHECKS/);
    expect(ALL_SQL).not.toMatch(/NOW\(|UTC_TIMESTAMP|SELECT/);
    const fks = ALL_SQL.match(/FOREIGN KEY/g) ?? [];
    const restrict =
      ALL_SQL.match(/ON DELETE RESTRICT ON UPDATE RESTRICT/g) ?? [];
    expect(fks.length).toBe(11); // invitaciones 5 + roles 2 + eventos 4
    expect(restrict.length).toBe(fks.length);
  });

  it('invitación: una clínica, token solo como hash, estado sin default y una pendiente por clínica+correo', () => {
    const cols = ddlColumns(CLINIC_INVITATIONS_CREATE_SQL);
    expect(cols.clinic_id).toEqual({ type: 'int unsigned', nullable: false });
    expect(cols.token_hash).toEqual({ type: 'binary(32)', nullable: false });
    expect(cols.status).toEqual({ type: 'varchar(20)', nullable: false });
    expect(cols.invited_user_id.nullable).toBe(true);
    expect(cols.invited_by.nullable).toBe(false);
    expect(Object.keys(cols)).not.toEqual(expect.arrayContaining(['role_id']));
    expect(
      Object.keys(cols).some((c) => /token$|password|secret/.test(c)),
    ).toBe(false);
    expect(CLINIC_INVITATIONS_CREATE_SQL).not.toMatch(
      /`status` varchar\(20\) NOT NULL DEFAULT/,
    );
    expect(CLINIC_INVITATIONS_CREATE_SQL).toContain(
      'UNIQUE KEY `uq_clinic_invitations_token_hash` (`token_hash`)',
    );
    expect(CLINIC_INVITATIONS_CREATE_SQL).toContain(
      'UNIQUE KEY `uq_clinic_invitations_clinic_email_slot` (`clinic_id`, `email_normalized`, `active_slot`)',
    );
    expect(CLINIC_INVITATIONS_CREATE_SQL).toContain(
      'UNIQUE KEY `uq_clinic_invitations_clinic_id_id` (`clinic_id`, `id`)',
    );
    expect(CLINIC_INVITATIONS_CREATE_SQL).toContain(
      "CHECK (`status` IN ('pending', 'accepted', 'revoked'))",
    );
    expect(CLINIC_INVITATIONS_CREATE_SQL).toContain(
      'CHECK (`expires_at` > `created_at`)',
    );
    expect(CLINIC_INVITATIONS_CREATE_SQL).toMatch(
      /created_at` datetime\(6\) NOT NULL,/,
    );
  });

  it('roles de invitación: PK compuesta y FK compuesta a la invitación de la misma clínica', () => {
    expect(CLINIC_INVITATION_ROLES_CREATE_SQL).toContain(
      'PRIMARY KEY (`clinic_id`, `invitation_id`, `clinic_role_id`)',
    );
    expect(CLINIC_INVITATION_ROLES_CREATE_SQL).toContain(
      'FOREIGN KEY (`clinic_id`, `invitation_id`) REFERENCES `clinic_invitations` (`clinic_id`, `id`)',
    );
    expect(CLINIC_INVITATION_ROLES_CREATE_SQL).toContain(
      'REFERENCES `clinic_roles` (`id`)',
    );
    expect(CLINIC_INVITATION_ROLES_CREATE_SQL).not.toMatch(
      /platform_roles|user_platform_roles/,
    );
  });

  it('eventos: append-only, resultado acotado y sin columnas de secretos', () => {
    const cols = ddlColumns(SECURITY_EVENTS_CREATE_SQL);
    expect(Object.keys(cols)).toEqual([
      'id',
      'event_type',
      'result',
      'actor_user_id',
      'subject_user_id',
      'clinic_id',
      'invitation_id',
      'details',
      'occurred_at',
    ]);
    expect(SECURITY_EVENTS_CREATE_SQL).not.toMatch(
      /updated_at|email|token|password/,
    );
    expect(SECURITY_EVENTS_CREATE_SQL).toContain(
      "CHECK (`result` IN ('success', 'denied', 'failed'))",
    );
  });
});

describe('OD-006-G08 — metadata real de TypeORM (sin conexión)', () => {
  let ds: DataSource;

  beforeAll(async () => {
    ds = new DataSource({
      type: 'mysql',
      database: 'sin_conexion_validacion_offline',
      entities: [resolve(API_ROOT, 'src', '**', '*.entity.ts')],
    });
    // buildMetadatas() es protected: solo en esta prueba offline (patrón de G06/G07).
    await (
      ds as unknown as { buildMetadatas(): Promise<void> }
    ).buildMetadatas();
  });

  it('no abre conexiones', () => {
    expect(ds.isInitialized).toBe(false);
  });

  it.each([
    [ClinicInvitation, CLINIC_INVITATIONS_CREATE_SQL],
    [ClinicInvitationRole, CLINIC_INVITATION_ROLES_CREATE_SQL],
    [SecurityEvent, SECURITY_EVENTS_CREATE_SQL],
  ])('%p: columnas y nulabilidad idénticas al DDL', (entity, sql) => {
    const meta = ds.getMetadata(entity);
    const ddl = ddlColumns(sql);
    expect(meta.columns.map((c) => c.databaseName).sort()).toEqual(
      Object.keys(ddl).sort(),
    );
    for (const c of meta.columns) {
      expect([c.databaseName, c.isNullable]).toEqual([
        c.databaseName,
        ddl[c.databaseName].nullable,
      ]);
    }
  });

  it.each([
    [ClinicInvitation, CLINIC_INVITATIONS_CREATE_SQL],
    [ClinicInvitationRole, CLINIC_INVITATION_ROLES_CREATE_SQL],
    [SecurityEvent, SECURITY_EVENTS_CREATE_SQL],
  ])(
    '%p: nombres de FK e índices presentes en el DDL, todos RESTRICT',
    (entity, sql) => {
      const meta = ds.getMetadata(entity);
      for (const fk of meta.foreignKeys) {
        expect(sql).toContain(`CONSTRAINT \`${fk.name}\` FOREIGN KEY`);
        expect([fk.onDelete, fk.onUpdate]).toEqual(['RESTRICT', 'RESTRICT']);
      }
      for (const idx of meta.indices) {
        expect(sql).toContain(`KEY \`${idx.name}\``);
      }
    },
  );

  it('la FK de roles de invitación es compuesta (clinic_id, invitation_id) -> (clinic_id, id)', () => {
    const fk = ds
      .getMetadata(ClinicInvitationRole)
      .foreignKeys.find(
        (f) => f.name === 'fk_clinic_invitation_roles_invitation',
      );
    expect(fk?.columnNames).toEqual(['clinic_id', 'invitation_id']);
    expect(fk?.referencedColumnNames).toEqual(['clinic_id', 'id']);
  });
});

describe('OD-006-G08 — up/down con preflights', () => {
  const runner = (answers: Record<string, unknown>) => {
    const sent: string[] = [];
    const qr = {
      query: (sql: string) => {
        sent.push(sql);
        return Promise.resolve(sql in answers ? answers[sql] : []);
      },
    } as unknown as QueryRunner;
    return { qr, sent };
  };
  const m = new InvitationsAndEvents1800000000007();

  it('up crea las tablas tras verificar que no existen y que hay dependencias', async () => {
    const { qr, sent } = runner({
      [INVITATIONS_TABLES_EXIST_PREFLIGHT_SQL]: [{ total: 0 }],
      [INVITATIONS_DEPENDENCIES_PREFLIGHT_SQL]: [{ total: '3' }],
    });
    await m.up(qr);
    expect(sent.slice(2)).toEqual([...INVITATIONS_AND_EVENTS_CREATE_ORDER]);
  });

  it.each([
    ['una tabla ya existe', { total: 1 }, { total: 3 }],
    ['preflight ilegible', 'x', { total: 3 }],
    ['falta una dependencia', { total: 0 }, { total: 2 }],
  ])('up aborta antes de DDL si %s', async (_l, exist, deps) => {
    const { qr, sent } = runner({
      [INVITATIONS_TABLES_EXIST_PREFLIGHT_SQL]: [exist],
      [INVITATIONS_DEPENDENCIES_PREFLIGHT_SQL]: [deps],
    });
    await expect(m.up(qr)).rejects.toThrow('abortada antes de DDL');
    expect(sent.some((s) => s.startsWith('CREATE'))).toBe(false);
  });

  it('down solo elimina con las tres tablas vacías', async () => {
    const empty = Object.fromEntries(
      INVITATIONS_AND_EVENTS_EMPTY_PREFLIGHTS.map((s) => [s, [{ total: 0 }]]),
    );
    const ok = runner(empty);
    await m.down(ok.qr);
    expect(ok.sent.slice(3)).toEqual([...INVITATIONS_AND_EVENTS_DROP_ORDER]);

    const busy = runner({
      ...empty,
      [INVITATIONS_AND_EVENTS_EMPTY_PREFLIGHTS[0]]: [{ total: 4 }],
    });
    await expect(m.down(busy.qr)).rejects.toThrow('no está vacía');
    expect(busy.sent.some((s) => s.startsWith('DROP'))).toBe(false);
  });
});

describe('OD-006-G08 — coherencia con el manifiesto', () => {
  it.each([
    ['clinic_invitations', 'ClinicInvitation'],
    ['clinic_invitation_roles', 'ClinicInvitationRole'],
    ['security_events', 'SecurityEvent'],
  ])('%s declarado con su clase y ruta existentes', (table, exportName) => {
    const d = EXPECTED_BASELINE_ENTITIES.find((e) => e.tableName === table);
    expect(d?.exportName).toBe(exportName);
    expect(existsSync(resolve(API_ROOT, d!.modulePath))).toBe(true);
  });

  it('clinic_invitations ya no declara role_id singular; los roles van en la junction', () => {
    const inv = EXPECTED_BASELINE_ENTITIES.find(
      (e) => e.tableName === 'clinic_invitations',
    );
    expect(inv?.foreignKeys.flatMap((f) => f.columns)).not.toContain('role_id');
    const roles = EXPECTED_BASELINE_ENTITIES.find(
      (e) => e.tableName === 'clinic_invitation_roles',
    );
    expect(roles?.primaryKey).toEqual({
      columns: ['clinic_id', 'invitation_id', 'clinic_role_id'],
      dbType: 'int unsigned',
      composite: true,
    });
  });

  it('la migración 07 existe en la ruta del manifiesto y sigue PENDING_IMPLEMENTATION', () => {
    const d = EXPECTED_BASELINE_MIGRATIONS.find((x) => x.order === 7)!;
    expect(existsSync(resolve(API_ROOT, d.modulePath))).toBe(true);
    expect(d.status).toBe('PENDING_IMPLEMENTATION');
    expect(new InvitationsAndEvents1800000000007().name).toBe(d.className);
  });
});
