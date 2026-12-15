/**
 * C4 — Equivalencia del SQL sobre MySQL/MariaDB REAL: consulta única (UNION ALL) frente a
 * las dos consultas anteriores, copiadas literalmente.
 *
 * Solo corre con OD_C4_EQUIV=1 y SOLO contra un host local (isLocalDatabaseHost).
 * Crea una base descartable `odonto_c4_equiv_<pid>_<tiempo>`, carga los casos límite, compara y
 * la borra al terminar. No lee ni escribe ninguna otra base. Conexión: DB_HOST, DB_PORT,
 * DB_USERNAME, DB_PASSWORD del entorno (usuario con permiso para crear y borrar bases).
 */
import {
  createConnection,
  type Connection,
  type RowDataPacket,
} from 'mysql2/promise';
import type { DataSource } from 'typeorm';
import { isLocalDatabaseHost } from '../database/mysql-connection.options';
import {
  CLINICS_CREATE_SQL,
  CLINIC_PERMISSIONS_CREATE_SQL,
  CLINIC_ROLES_CREATE_SQL,
  CLINIC_ROLE_PERMISSIONS_CREATE_SQL,
} from '../database/migrations/1800000000005-ClinicsAndRoles';
import {
  CLINIC_MEMBERSHIPS_CREATE_SQL,
  CLINIC_MEMBERSHIP_ROLES_CREATE_SQL,
} from '../database/migrations/1800000000006-MembershipsAndEmployees';
import {
  ClinicAccessService,
  type ActiveClinicMembership,
} from './clinic-access.service';

const RUN = process.env.OD_C4_EQUIV === '1';
const d = RUN ? describe : describe.skip;

/** SQL ANTERIOR (3bb6c3f), literal. */
const LEGACY_ROLES_SQL = `
  SELECT m.id AS membership_id, c.id AS clinic_id, c.name AS clinic_name,
         c.code AS clinic_code, r.code AS role_code, r.name AS role_name
    FROM clinic_memberships m
    JOIN clinics c ON c.id = m.clinic_id AND c.status = 'active'
    JOIN clinic_membership_roles mr
      ON mr.clinic_id = m.clinic_id AND mr.membership_id = m.id AND mr.status = 'active'
    JOIN clinic_roles r ON r.id = mr.clinic_role_id
   WHERE m.user_id = ? AND m.status = 'active' __CLINIC__
   ORDER BY c.name, c.id, r.code`;
const LEGACY_PERMISSIONS_SQL = `
  SELECT DISTINCT m.clinic_id AS clinic_id, p.code AS code
    FROM clinic_memberships m
    JOIN clinics c ON c.id = m.clinic_id AND c.status = 'active'
    JOIN clinic_membership_roles mr
      ON mr.clinic_id = m.clinic_id AND mr.membership_id = m.id AND mr.status = 'active'
    JOIN clinic_role_permissions rp ON rp.role_id = mr.clinic_role_id
    JOIN clinic_permissions p ON p.id = rp.permission_id
   WHERE m.user_id = ? AND m.status = 'active' __CLINIC__
   ORDER BY p.code`;

type Row = Record<string, unknown>;

/** Implementación anterior completa (2 viajes), sobre la conexión real. */
async function legacy(
  conn: Connection,
  userId: number,
  clinicId?: number,
): Promise<ActiveClinicMembership[]> {
  const filter = clinicId === undefined ? '' : 'AND m.clinic_id = ?';
  const params = clinicId === undefined ? [userId] : [userId, clinicId];
  const [roleRows] = await conn.query<RowDataPacket[]>(
    LEGACY_ROLES_SQL.replace('__CLINIC__', filter),
    params,
  );
  const permRows = (roleRows as Row[]).length
    ? ((
        await conn.query<RowDataPacket[]>(
          LEGACY_PERMISSIONS_SQL.replace('__CLINIC__', filter),
          params,
        )
      )[0] as Row[])
    : [];
  const byClinic = new Map<number, ActiveClinicMembership>();
  for (const row of roleRows as Row[]) {
    const id = Number(row.clinic_id);
    let entry = byClinic.get(id);
    if (!entry) {
      entry = {
        membership_id: Number(row.membership_id),
        clinic: {
          id,
          name: row.clinic_name as string,
          code: (row.clinic_code as string | null) ?? null,
        },
        roles: [],
        permissions: [],
      };
      byClinic.set(id, entry);
    }
    if (!entry.roles.some((r) => r.code === row.role_code))
      entry.roles.push({
        code: row.role_code as string,
        name: row.role_name as string,
      });
  }
  for (const row of permRows) {
    const entry = byClinic.get(Number(row.clinic_id));
    if (entry && !entry.permissions.includes(row.code as string))
      entry.permissions.push(row.code as string);
  }
  return [...byClinic.values()];
}

/** DDL de las migraciones 05/06 sin la FK a `usuarios` (fuera de este esquema mínimo). */
const DDL = [
  CLINICS_CREATE_SQL,
  CLINIC_ROLES_CREATE_SQL,
  CLINIC_PERMISSIONS_CREATE_SQL,
  CLINIC_ROLE_PERMISSIONS_CREATE_SQL,
  CLINIC_MEMBERSHIPS_CREATE_SQL.split('\n')
    .filter((l) => !l.includes('fk_clinic_memberships_user_id'))
    .join('\n'),
  CLINIC_MEMBERSHIP_ROLES_CREATE_SQL,
];

const SEED = [
  "INSERT INTO clinics (id, name, code, status) VALUES (1,'Mia',NULL,'active'),(2,'Alfa','A2','active'),(3,'Suspendida',NULL,'suspended'),(4,'Zeta','Z4','active'),(5,'Baja',NULL,'disabled')",
  "INSERT INTO clinic_roles (id, code, name) VALUES (1,'clinic_admin','Admin'),(2,'dentist','Odontólogo'),(3,'reception','Recepción')",
  "INSERT INTO clinic_permissions (id, code, name) VALUES (1,'clinic.a.read','A'),(2,'clinic.b.write','B'),(3,'clinic.c.manage','C')",
  'INSERT INTO clinic_role_permissions (role_id, permission_id) VALUES (1,1),(1,2),(1,3),(2,1),(2,2)',
  // membresías: (id, clínica, usuario, estado)
  "INSERT INTO clinic_memberships (id, clinic_id, user_id, status, suspended_at, revoked_at) VALUES (10,1,4,'active',NULL,NULL),(11,2,4,'active',NULL,NULL),(12,3,4,'active',NULL,NULL),(13,4,4,'suspended',NOW(6),NULL),(14,5,4,'active',NULL,NULL),(15,1,5,'active',NULL,NULL),(16,4,5,'active',NULL,NULL),(17,2,6,'revoked',NULL,NOW(6))",
  // 10: admin+dentist (permisos repetidos) · 11: dentist revocado + reception sin permisos ·
  // 12: clínica suspendida · 13: membresía suspendida · 14: clínica dada de baja ·
  // 15: otro usuario · 16: todas las asignaciones revocadas · 17: membresía revocada
  "INSERT INTO clinic_membership_roles (clinic_id, membership_id, clinic_role_id, status, revoked_at) VALUES (1,10,1,'active',NULL),(1,10,2,'active',NULL),(2,11,2,'revoked',NOW(6)),(2,11,3,'active',NULL),(3,12,1,'active',NULL),(4,13,1,'active',NULL),(5,14,2,'active',NULL),(1,15,2,'active',NULL),(4,16,1,'revoked',NOW(6)),(2,17,2,'active',NULL)",
];

d(
  'C4 — equivalencia del SQL sobre MySQL/MariaDB real (base descartable)',
  () => {
    const host = process.env.DB_HOST;
    const db = `odonto_c4_equiv_${process.pid}_${Date.now()}`;
    let conn: Connection;
    let service: ClinicAccessService;
    /** Solo se borra la base que esta prueba creó (CREATE sin IF NOT EXISTS falla si ya existe). */
    let created = false;

    beforeAll(async () => {
      if (!isLocalDatabaseHost(host)) {
        throw new Error(
          `OD_C4_EQUIV solo se ejecuta contra un host local (DB_HOST="${host}").`,
        );
      }
      const user = process.env.DB_USERNAME?.trim();
      if (!user || ['root', 'odontomy_local'].includes(user.toLowerCase())) {
        throw new Error('C4 requiere una cuenta de pruebas independiente.');
      }
      conn = await createConnection({
        host,
        port: parseInt(process.env.DB_PORT || '3306', 10),
        user,
        password: process.env.DB_PASSWORD,
        charset: 'utf8mb4',
      });
      await conn.query(
        `CREATE DATABASE \`${db}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
      );
      created = true;
      await conn.query(`USE \`${db}\``);
      for (const sql of [...DDL, ...SEED]) await conn.query(sql);
      service = new ClinicAccessService({
        query: async (sql: string, params: unknown[]) =>
          (await conn.query(sql, params))[0],
      } as unknown as DataSource);
    });

    afterAll(async () => {
      if (!conn) return;
      try {
        if (created) await conn.query(`DROP DATABASE \`${db}\``);
      } finally {
        await conn.end();
      }
    });

    const USERS = [4, 5, 6, 7];
    const CLINICS: Array<number | undefined> = [undefined, 1, 2, 3, 4, 5, 99];

    it.each(USERS.flatMap((u) => CLINICS.map((c) => [u, c] as const)))(
      'usuario %s, clínica %s: misma salida que las 2 consultas anteriores',
      async (userId, clinicId) => {
        const nuevo = await service.activeMemberships(userId, clinicId);
        expect(nuevo).toEqual(await legacy(conn, userId, clinicId));
      },
    );

    it('casos esperados explícitos', async () => {
      const u4 = await service.activeMemberships(4);
      expect(u4.map((m) => m.clinic.name)).toEqual(['Alfa', 'Mia']); // orden c.name
      const mia = u4.find((m) => m.clinic.id === 1)!;
      expect(mia.roles.map((r) => r.code)).toEqual(['clinic_admin', 'dentist']);
      expect(mia.permissions).toEqual([
        'clinic.a.read',
        'clinic.b.write',
        'clinic.c.manage',
      ]);
      const alfa = u4.find((m) => m.clinic.id === 2)!;
      expect(alfa.roles.map((r) => r.code)).toEqual(['reception']); // dentist revocado
      expect(alfa.permissions).toEqual([]);
      expect(await service.resolve(4, 3)).toBeNull(); // clínica suspendida
      expect(await service.resolve(4, 4)).toBeNull(); // membresía suspendida
      expect(await service.resolve(4, 5)).toBeNull(); // clínica dada de baja
      expect(await service.resolve(5, 4)).toBeNull(); // todas las asignaciones revocadas
      expect(await service.resolve(6, 2)).toBeNull(); // membresía revocada
      expect(await service.activeMemberships(7)).toEqual([]);
      expect((await service.resolve(5, 1))?.permissions).toEqual([
        'clinic.a.read',
        'clinic.b.write',
      ]);
    });
  },
);
