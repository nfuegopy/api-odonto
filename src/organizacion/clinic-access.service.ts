import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

export interface ActiveClinicMembership {
  membership_id: number;
  clinic: { id: number; name: string; code: string | null };
  roles: Array<{ code: string; name: string }>;
  permissions: string[];
}

/** Contexto clínico resuelto por ClinicContextGuard para la petición actual. */
export interface ClinicContext {
  clinic_id: number;
  clinic_name: string;
  membership_id: number;
  roles: string[];
  permissions: string[];
}

interface RoleRow {
  membership_id: number | string;
  clinic_id: number | string;
  clinic_name: string;
  clinic_code: string | null;
  role_code: string;
  role_name: string;
}

interface PermissionRow {
  clinic_id: number | string;
  code: string;
}

export class ClinicSchemaMissingError extends Error {}

const isMissingTable = (error: unknown): boolean => {
  const e = error as { code?: string; driverError?: { code?: string } };
  return (
    e?.code === 'ER_NO_SUCH_TABLE' ||
    e?.driverError?.code === 'ER_NO_SUCH_TABLE'
  );
};

/*
 * Una membresía concede acceso SOLO si, en el momento de la consulta:
 * clínica `active` + membresía `active` + al menos un rol `active`.
 * Los permisos efectivos son la unión de los permisos de esos roles.
 * Todo se lee de la base en cada llamada (nada del JWT ni del cliente), así una
 * suspensión o revocación corta el acceso en la petición siguiente.
 */
const ROLES_SQL = `
  SELECT m.id AS membership_id, c.id AS clinic_id, c.name AS clinic_name,
         c.code AS clinic_code, r.code AS role_code, r.name AS role_name
    FROM clinic_memberships m
    JOIN clinics c ON c.id = m.clinic_id AND c.status = 'active'
    JOIN clinic_membership_roles mr
      ON mr.clinic_id = m.clinic_id AND mr.membership_id = m.id AND mr.status = 'active'
    JOIN clinic_roles r ON r.id = mr.clinic_role_id
   WHERE m.user_id = ? AND m.status = 'active' __CLINIC__
   ORDER BY c.name, c.id, r.code`;

const PERMISSIONS_SQL = `
  SELECT DISTINCT m.clinic_id AS clinic_id, p.code AS code
    FROM clinic_memberships m
    JOIN clinics c ON c.id = m.clinic_id AND c.status = 'active'
    JOIN clinic_membership_roles mr
      ON mr.clinic_id = m.clinic_id AND mr.membership_id = m.id AND mr.status = 'active'
    JOIN clinic_role_permissions rp ON rp.role_id = mr.clinic_role_id
    JOIN clinic_permissions p ON p.id = rp.permission_id
   WHERE m.user_id = ? AND m.status = 'active' __CLINIC__
   ORDER BY p.code`;

/**
 * OD-006 V1-6 — Acceso clínico efectivo de un usuario (B3). Fuente única para
 * GET /auth/memberships, /auth/me y ClinicContextGuard.
 *
 * - platform_admin NO concede nada aquí: solo cuentan las membresías.
 * - Sin el esquema clínico (p. ej. dev sin migraciones 05–07) lanza
 *   ClinicSchemaMissingError; cada llamador decide (503 en el guard, [] en /auth/me).
 */
@Injectable()
export class ClinicAccessService {
  private readonly logger = new Logger(ClinicAccessService.name);

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async activeMemberships(
    userId: number,
    clinicId?: number,
  ): Promise<ActiveClinicMembership[]> {
    const filter = clinicId === undefined ? '' : 'AND m.clinic_id = ?';
    const params = clinicId === undefined ? [userId] : [userId, clinicId];
    let roleRows: RoleRow[];
    let permRows: PermissionRow[];
    try {
      roleRows = await this.dataSource.query(
        ROLES_SQL.replace('__CLINIC__', filter),
        params,
      );
      permRows = roleRows.length
        ? await this.dataSource.query(
            PERMISSIONS_SQL.replace('__CLINIC__', filter),
            params,
          )
        : [];
    } catch (error) {
      if (isMissingTable(error)) {
        this.logger.error('Esquema clínico ausente en la base.');
        throw new ClinicSchemaMissingError();
      }
      throw error;
    }

    const byClinic = new Map<number, ActiveClinicMembership>();
    for (const row of roleRows) {
      const id = Number(row.clinic_id);
      let entry = byClinic.get(id);
      if (!entry) {
        entry = {
          membership_id: Number(row.membership_id),
          clinic: { id, name: row.clinic_name, code: row.clinic_code ?? null },
          roles: [],
          permissions: [],
        };
        byClinic.set(id, entry);
      }
      if (!entry.roles.some((r) => r.code === row.role_code))
        entry.roles.push({ code: row.role_code, name: row.role_name });
    }
    for (const row of permRows) {
      const entry = byClinic.get(Number(row.clinic_id));
      if (entry && !entry.permissions.includes(row.code))
        entry.permissions.push(row.code);
    }
    return [...byClinic.values()];
  }

  /** Contexto para una clínica concreta, o null si el usuario no tiene acceso. */
  async resolve(
    userId: number,
    clinicId: number,
  ): Promise<ClinicContext | null> {
    const [m] = await this.activeMemberships(userId, clinicId);
    if (!m || m.clinic.id !== clinicId) return null;
    return {
      clinic_id: m.clinic.id,
      clinic_name: m.clinic.name,
      membership_id: m.membership_id,
      roles: m.roles.map((r) => r.code),
      permissions: [...m.permissions],
    };
  }
}
