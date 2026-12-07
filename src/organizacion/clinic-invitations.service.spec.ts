import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FindOperator } from 'typeorm';
import * as bcrypt from 'bcrypt';
import {
  ClinicInvitationsService,
  INVITATION_INVALID_MESSAGE,
  digestInvitationToken,
  maskEmail,
} from './clinic-invitations.service';
import { ClinicMembersService } from './clinic-members.service';
import { Clinic } from './entities/clinic.entity';
import { ClinicRole } from './entities/clinic-role.entity';
import { ClinicInvitation } from './entities/clinic-invitation.entity';
import { ClinicInvitationRole } from './entities/clinic-invitation-role.entity';
import { ClinicMembership } from './entities/clinic-membership.entity';
import { ClinicMembershipRole } from './entities/clinic-membership-role.entity';
import { Usuario } from '../gestion/usuarios/entities/usuario.entity';
import { Persona } from '../gestion/personas/entities/persona.entity';
import { SecurityEvent } from '../identidad/entities/security-event.entity';
import { SecurityEventsService } from '../identidad/security-events.service';
import type { UsuariosService } from '../gestion/usuarios/usuarios.service';
import type { NotificationsService } from '../common/notifications/notifications.service';
import type { ClinicInvitationInput } from '../common/notifications/templates/email-templates';

/* ------------------------------------------------------------------------ */
/* Base simulada: transacciones con undo-log, bloqueo por usuario y UNIQUE    */
/* equivalentes a la migración 07 (slot, hash, membresía clínica+usuario).   */
/* ------------------------------------------------------------------------ */
type Row = Record<string, unknown>;
const ENTITIES = [
  Clinic,
  ClinicRole,
  Usuario,
  Persona,
  ClinicInvitation,
  ClinicInvitationRole,
  ClinicMembership,
  ClinicMembershipRole,
  SecurityEvent,
] as const;
const dup = () => Object.assign(new Error('dup'), { code: 'ER_DUP_ENTRY' });

function matches(row: Row, where: Row): boolean {
  return Object.entries(where).every(([k, cond]) => {
    const v = row[k];
    if (cond instanceof FindOperator) {
      if (cond.type === 'in') return (cond.value as unknown[]).includes(v);
      throw new Error(`operador ${cond.type}`);
    }
    if (Buffer.isBuffer(cond)) return Buffer.isBuffer(v) && cond.equals(v);
    return v === cond;
  });
}

class Db {
  tables = new Map<unknown, Row[]>(ENTITIES.map((e) => [e, []]));
  seq = new Map<unknown, number>(ENTITIES.map((e) => [e, 0]));
  locks = new Map<number, Promise<void>>();
  failOnMembershipInsert = false;

  rows(e: unknown) {
    return this.tables.get(e)!;
  }

  unique(e: unknown, row: Row) {
    const others = this.rows(e).filter((r) => r !== row);
    const clash = (keys: string[], skipNull = false) =>
      others.some((o) =>
        keys.every((k) =>
          skipNull && row[k] == null
            ? false
            : Buffer.isBuffer(row[k])
              ? row[k].equals(o[k] as Buffer)
              : o[k] === row[k],
        ),
      );
    if (e === Usuario && clash(['email_normalized'])) throw dup();
    if (
      e === ClinicMembership &&
      (this.failOnMembershipInsert || clash(['clinic_id', 'user_id']))
    )
      throw dup();
    if (
      e === ClinicInvitation &&
      (clash(['token_hash']) ||
        (row.active_slot != null &&
          clash(['clinic_id', 'email_normalized', 'active_slot'], true)))
    )
      throw dup();
    if (
      e === ClinicInvitationRole &&
      clash(['clinic_id', 'invitation_id', 'clinic_role_id'])
    )
      throw dup();
    if (
      e === ClinicMembershipRole &&
      clash(['clinic_id', 'membership_id', 'clinic_role_id'])
    )
      throw dup();
  }

  repo(e: unknown, undo: Array<() => void> | null) {
    const rows = () => this.rows(e);
    const add = (data: Row) => {
      const row: Row = { ...data };
      if (
        row.id === undefined &&
        e !== ClinicInvitationRole &&
        e !== ClinicMembershipRole
      ) {
        this.seq.set(e, this.seq.get(e)! + 1);
        row.id = this.seq.get(e);
      }
      if (e === ClinicMembership)
        row.created_at ??= new Date('2026-12-07T12:00:00Z');
      this.unique(e, row);
      rows().push(row);
      undo?.push(() => rows().splice(rows().indexOf(row), 1));
      return row;
    };
    return {
      create: (d: Row) => ({ ...d }),
      save: (d: Row) => Promise.resolve({ ...add(d) }),
      insert: (d: Row | Row[]) => {
        const list = Array.isArray(d) ? d : [d];
        const added = list.map(add);
        return Promise.resolve({
          identifiers: added.map((r) => ({ id: r.id })),
        });
      },
      update: (where: Row, patch: Row) => {
        const hit = rows().filter((r) => matches(r, where));
        for (const r of hit) {
          const before = { ...r };
          for (const [k, v] of Object.entries(patch))
            r[k] = typeof v === 'function' ? (r[k] as number) + 1 : v;
          try {
            this.unique(e, r);
          } catch (err) {
            Object.assign(r, before);
            throw err;
          }
          undo?.push(() => Object.assign(r, before));
        }
        return Promise.resolve({ affected: hit.length });
      },
      findOne: ({ where }: { where: Row }) => {
        const r = rows().find((x) => matches(x, where));
        return Promise.resolve(r ? { ...r } : null);
      },
      findOneOrFail: ({ where }: { where: Row }) => {
        const r = rows().find((x) => matches(x, where));
        if (!r) return Promise.reject(new Error('not found'));
        return Promise.resolve({ ...r });
      },
      find: ({ where }: { where?: Row } = {}) =>
        Promise.resolve(
          rows()
            .filter((x) => !where || matches(x, where))
            .map((x) => ({ ...x })),
        ),
    };
  }

  manager(undo: Array<() => void> | null) {
    return {
      getRepository: (e: unknown) => this.repo(e, undo),
      transaction: <T>(work: (m: unknown) => Promise<T>) =>
        this.transaction(work),
    };
  }

  async transaction<T>(work: (m: unknown) => Promise<T>): Promise<T> {
    const undo: Array<() => void> = [];
    try {
      return await work(this.manager(undo));
    } catch (err) {
      for (const fn of undo.reverse()) fn();
      throw err;
    }
  }

  async withLockedUser<T>(
    id: number,
    work: (u: Usuario, m: unknown) => Promise<T>,
  ): Promise<T> {
    const prev = this.locks.get(id) ?? Promise.resolve();
    let release!: () => void;
    const mine = new Promise<void>((r) => (release = r));
    this.locks.set(
      id,
      prev.then(() => mine),
    );
    await prev;
    try {
      return await this.transaction(async (m) => {
        await new Promise((r) => setImmediate(r));
        const u = this.rows(Usuario).find((x) => x.id === id);
        if (!u) throw Object.assign(new Error('nf'), { status: 404 });
        return work({ ...u } as unknown as Usuario, m);
      });
    } finally {
      release();
    }
  }
}

class TestInvitations extends ClinicInvitationsService {
  clock = new Date('2026-12-07T12:00:00.000Z');
  protected now() {
    return new Date(this.clock.getTime());
  }
  advance(ms: number) {
    this.clock = new Date(this.clock.getTime() + ms);
  }
}

const H = 60 * 60 * 1000;
const PASSWORD = 'clave-efimera-' + Math.random().toString(36).slice(2);

function setup() {
  const db = new Db();
  const sent: Array<{ to: string; input: ClinicInvitationInput }> = [];
  const mail = {
    sendClinicInvitation: jest.fn(
      (to: string, input: ClinicInvitationInput) => {
        sent.push({ to, input });
        return Promise.resolve();
      },
    ),
  };
  const usuarios = {
    withLockedUser: <T>(
      id: number,
      w: (u: Usuario, m: unknown) => Promise<T>,
    ) => db.withLockedUser(id, w),
    updatePassword: async (
      id: number,
      hash: string,
      m: ReturnType<Db['manager']>,
    ) => {
      const u = await m.getRepository(Usuario).findOne({ where: { id } });
      await m
        .getRepository(Usuario)
        .update(
          { id },
          { password: hash, authz_version: (u!.authz_version as number) + 1 },
        );
    },
  } as unknown as UsuariosService;
  const events = new SecurityEventsService();
  const invRepo = {
    ...db.repo(ClinicInvitation, null),
    manager: db.manager(null),
  };
  const service = new TestInvitations(
    invRepo as never,
    usuarios,
    mail as unknown as NotificationsService,
    events,
    new ConfigService({ FRONTEND_URL: 'http://127.0.0.1:8100' }),
  );
  const members = new ClinicMembersService(
    { ...db.repo(ClinicMembership, null), manager: db.manager(null) } as never,
    events,
  );

  // Datos sintéticos: catálogo, dos clínicas, admin de plataforma (1) y una cuenta activa (2).
  const add = (e: unknown, r: Row) => db.rows(e).push(r);
  for (const [id, code, name] of [
    [7, 'clinic_admin', 'Administrador de clínica'],
    [8, 'dentist', 'Odontólogo'],
    [9, 'staff_future', 'Personal'],
  ] as const)
    add(ClinicRole, { id, code, name });
  add(Clinic, { id: 11, name: 'Clínica A', status: 'active' });
  add(Clinic, { id: 12, name: 'Clínica B', status: 'active' });
  add(Persona, { id: 1, nombre: 'Plataforma', apellido: 'Admin' });
  add(Persona, { id: 2, nombre: 'Bruno', apellido: 'Activo' });
  add(Usuario, {
    id: 1,
    email: 'admin@example.test',
    email_normalized: 'admin@example.test',
    persona_id: 1,
    account_status: 'active',
    email_verified_at: new Date(),
    authz_version: 3,
    password: 'x',
  });
  add(Usuario, {
    id: 2,
    email: 'bruno@example.test',
    email_normalized: 'bruno@example.test',
    persona_id: 2,
    account_status: 'active',
    email_verified_at: new Date(),
    authz_version: 1,
    password: 'x',
  });
  db.seq.set(Persona, 2);
  db.seq.set(Usuario, 2);
  const tokenOf = (i = sent.length - 1) =>
    new URL(sent[i].input.acceptUrl).hash.replace('#token=', '');
  const issueNew = (email = 'nueva@example.test', roles = ['clinic_admin']) =>
    service.issue(
      11,
      { email, nombre: 'Nora', apellido: 'Nueva', role_codes: roles },
      1,
    );
  return { db, sent, mail, service, members, tokenOf, issueNew };
}

describe('INV-1 emisión', () => {
  it('cuenta nueva: crea pendiente sin contraseña utilizable, invitación con hash, roles y evento; envía enlace', async () => {
    const { db, sent, issueNew, tokenOf } = setup();
    const res = await issueNew('  Nueva@Example.TEST ', [
      'clinic_admin',
      'dentist',
    ]);
    expect(res).toMatchObject({
      clinic_id: 11,
      email: 'nueva@example.test',
      status: 'pending',
      roles: ['clinic_admin', 'dentist'],
      email_sent: true,
    });
    const user = db
      .rows(Usuario)
      .find((u) => u.email_normalized === 'nueva@example.test')!;
    expect(user).toMatchObject({
      account_status: 'pending_email',
      activo: false,
      email_verified_at: null,
      rol_id: null,
    });
    expect(String(user.password)).toMatch(/^\$2[aby]\$10\$/);
    const inv = db.rows(ClinicInvitation)[0];
    expect(inv).toMatchObject({
      clinic_id: 11,
      invited_user_id: user.id,
      invited_by: 1,
      status: 'pending',
      active_slot: 1,
    });
    expect(
      (inv.expires_at as Date).getTime() - (inv.created_at as Date).getTime(),
    ).toBe(48 * H);
    expect(
      db
        .rows(ClinicInvitationRole)
        .map((r) => r.clinic_role_id)
        .sort(),
    ).toEqual([7, 8]);
    const token = tokenOf();
    expect(
      (inv.token_hash as Buffer).equals(digestInvitationToken(token)),
    ).toBe(true);
    expect(sent[0]).toMatchObject({
      to: 'nueva@example.test',
      input: {
        clinicName: 'Clínica A',
        needsPassword: true,
        roleNames: ['Administrador de clínica', 'Odontólogo'],
      },
    });
    expect(sent[0].input.acceptUrl).toMatch(
      /^http:\/\/127\.0\.0\.1:8100\/invitacion#token=/,
    );
    const ev = db.rows(SecurityEvent)[0];
    expect(ev).toMatchObject({
      event_type: 'invitation.issued',
      result: 'success',
      actor_user_id: 1,
      subject_user_id: user.id,
      clinic_id: 11,
      invitation_id: inv.id,
    });
    expect(JSON.stringify([...db.tables.values()])).not.toContain(token);
    expect(JSON.stringify(ev)).not.toMatch(/example\.test/);
  });

  it('cuenta existente activa: no duplica usuario y el correo no pide contraseña', async () => {
    const { db, sent, service } = setup();
    await service.issue(
      11,
      { email: 'bruno@example.test', role_codes: ['dentist'] },
      1,
    );
    expect(db.rows(Usuario)).toHaveLength(2);
    expect(db.rows(ClinicInvitation)[0].invited_user_id).toBe(2);
    expect(sent[0].input.needsPassword).toBe(false);
  });

  it.each([
    [
      'rol no invitable (staff_future)',
      {
        email: 'x@example.test',
        nombre: 'A',
        apellido: 'B',
        role_codes: ['staff_future'],
      },
      UnprocessableEntityException,
    ],
    [
      'sin roles',
      { email: 'x@example.test', nombre: 'A', apellido: 'B', role_codes: [] },
      UnprocessableEntityException,
    ],
    [
      'cuenta nueva sin nombre',
      { email: 'x@example.test', role_codes: ['dentist'] },
      UnprocessableEntityException,
    ],
  ])('rechaza %s sin escribir nada', async (_l, input, err) => {
    const { db, service, sent } = setup();
    await expect(service.issue(11, input, 1)).rejects.toBeInstanceOf(err);
    expect(db.rows(ClinicInvitation)).toHaveLength(0);
    expect(db.rows(Usuario)).toHaveLength(2);
    expect(sent).toHaveLength(0);
  });

  it('clínica inexistente 404 y clínica no activa 409', async () => {
    const { db, service } = setup();
    await expect(
      service.issue(
        999,
        { email: 'bruno@example.test', role_codes: ['dentist'] },
        1,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    db.rows(Clinic)[0].status = 'suspended';
    await expect(
      service.issue(
        11,
        { email: 'bruno@example.test', role_codes: ['dentist'] },
        1,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('ya miembro: 409; cuenta suspendida: 422', async () => {
    const { db, service } = setup();
    db.rows(ClinicMembership).push({
      id: 1,
      clinic_id: 11,
      user_id: 2,
      status: 'revoked',
    });
    await expect(
      service.issue(
        11,
        { email: 'bruno@example.test', role_codes: ['dentist'] },
        1,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    db.rows(Usuario)[1].account_status = 'suspended';
    await expect(
      service.issue(
        12,
        { email: 'bruno@example.test', role_codes: ['dentist'] },
        1,
      ),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('reemitir al mismo correo revoca la pendiente anterior (una sola pendiente por clínica)', async () => {
    const { db, issueNew } = setup();
    await issueNew();
    await issueNew();
    const [first, second] = db.rows(ClinicInvitation);
    expect(first).toMatchObject({
      status: 'revoked',
      active_slot: null,
      revoked_by: 1,
    });
    expect(second).toMatchObject({ status: 'pending', active_slot: 1 });
    expect(db.rows(Usuario)).toHaveLength(3);
  });

  it('el mismo correo puede tener pendientes en clínicas distintas', async () => {
    const { db, service } = setup();
    await service.issue(
      11,
      { email: 'bruno@example.test', role_codes: ['dentist'] },
      1,
    );
    await service.issue(
      12,
      { email: 'bruno@example.test', role_codes: ['clinic_admin'] },
      1,
    );
    expect(
      db.rows(ClinicInvitation).filter((i) => i.status === 'pending'),
    ).toHaveLength(2);
  });

  it('si el envío falla, la invitación queda pendiente y email_sent=false', async () => {
    const { db, mail, issueNew } = setup();
    mail.sendClinicInvitation.mockRejectedValueOnce(new Error('smtp'));
    await expect(issueNew()).resolves.toMatchObject({
      email_sent: false,
      status: 'pending',
    });
    expect(db.rows(ClinicInvitation)[0].status).toBe('pending');
  });
});

describe('INV-1 listado, reenvío y revocación', () => {
  it('lista con roles y marca vencidas', async () => {
    const { service, issueNew } = setup();
    await issueNew();
    expect((await service.list(11))[0]).toMatchObject({
      status: 'pending',
      roles: ['clinic_admin'],
    });
    service.advance(49 * H);
    expect(await service.list(11, 'expired')).toHaveLength(1);
    await expect(service.list(999)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('reenviar rota el token (el anterior deja de servir), respeta espera y máximo', async () => {
    const { db, service, issueNew, tokenOf } = setup();
    const inv = await issueNew();
    const old = tokenOf();
    await expect(service.resend(11, inv.id, 1)).rejects.toThrow(
      'Esperá un minuto',
    );
    service.advance(61 * 1000);
    await service.resend(11, inv.id, 1);
    await expect(service.preview(old)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(service.preview(tokenOf())).resolves.toMatchObject({
      clinic_name: 'Clínica A',
    });
    for (let i = 0; i < 4; i++) {
      service.advance(61 * 1000);
      await service.resend(11, inv.id, 1);
    }
    service.advance(61 * 1000);
    await expect(service.resend(11, inv.id, 1)).rejects.toThrow(
      'máximo de reenvíos',
    );
    expect(
      db
        .rows(SecurityEvent)
        .filter((e) => e.event_type === 'invitation.resent'),
    ).toHaveLength(5);
  });

  it('revocar es idempotente, invalida el token y no se aplica a otra clínica', async () => {
    const { service, issueNew, tokenOf } = setup();
    const inv = await issueNew();
    await expect(service.revoke(12, inv.id, 1)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(service.resend(12, inv.id, 1)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(service.revoke(11, inv.id, 1)).resolves.toMatchObject({
      status: 'revoked',
    });
    await expect(service.revoke(11, inv.id, 1)).resolves.toMatchObject({
      status: 'revoked',
    });
    await expect(service.accept(tokenOf(), PASSWORD, null)).rejects.toThrow(
      INVITATION_INVALID_MESSAGE,
    );
  });
});

describe('INV-2 vista previa y aceptación', () => {
  it('vista previa: clínica, roles, correo enmascarado y si necesita contraseña', async () => {
    const { service, issueNew, tokenOf } = setup();
    await issueNew();
    await expect(service.preview(tokenOf())).resolves.toMatchObject({
      clinic_name: 'Clínica A',
      roles: [{ code: 'clinic_admin', name: 'Administrador de clínica' }],
      email_hint: 'n***@e***.test',
      needs_password: true,
    });
    expect(maskEmail('ana@dominio.com.py')).toBe('a***@d***.com.py');
  });

  it('cuenta nueva: verifica el correo, fija la contraseña y crea la membresía con exactamente sus roles', async () => {
    const { db, service, issueNew, tokenOf } = setup();
    await issueNew('nueva@example.test', ['clinic_admin', 'dentist']);
    const res = await service.accept(tokenOf(), PASSWORD, null);
    expect(res).toMatchObject({
      clinic_id: 11,
      clinic_name: 'Clínica A',
      roles: ['clinic_admin', 'dentist'],
      account_activated: true,
    });
    const user = db
      .rows(Usuario)
      .find((u) => u.email_normalized === 'nueva@example.test')!;
    expect(user).toMatchObject({
      account_status: 'active',
      activo: true,
      authz_version: 2,
    });
    expect(user.email_verified_at).toBeInstanceOf(Date);
    expect(await bcrypt.compare(PASSWORD, String(user.password))).toBe(true);
    expect(db.rows(ClinicMembership)).toEqual([
      expect.objectContaining({
        clinic_id: 11,
        user_id: user.id,
        status: 'active',
      }),
    ]);
    expect(
      db
        .rows(ClinicMembershipRole)
        .map((r) => [r.clinic_role_id, r.status])
        .sort(),
    ).toEqual([
      [7, 'active'],
      [8, 'active'],
    ]);
    expect(db.rows(ClinicInvitation)[0]).toMatchObject({
      status: 'accepted',
      active_slot: null,
      accepted_by: user.id,
    });
    expect(db.rows(SecurityEvent).map((e) => e.event_type)).toEqual([
      'invitation.issued',
      'invitation.accepted',
    ]);
  });

  it('cuenta nueva sin contraseña: 422 y nada cambia', async () => {
    const { db, service, issueNew, tokenOf } = setup();
    await issueNew();
    await expect(
      service.accept(tokenOf(), undefined, null),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(db.rows(ClinicMembership)).toHaveLength(0);
    expect(db.rows(ClinicInvitation)[0].status).toBe('pending');
  });

  it('cuenta existente: exige sesión del mismo usuario (401/403) y luego se incorpora sin duplicar usuario', async () => {
    const { db, service, tokenOf } = setup();
    await service.issue(
      11,
      { email: 'bruno@example.test', role_codes: ['dentist'] },
      1,
    );
    const token = tokenOf();
    await expect(service.accept(token, undefined, null)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    await expect(service.accept(token, undefined, 1)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(service.accept(token, undefined, 2)).resolves.toMatchObject({
      roles: ['dentist'],
      account_activated: false,
    });
    expect(db.rows(Usuario)).toHaveLength(2);
    expect(db.rows(Usuario)[1].authz_version).toBe(2); // privilegios nuevos: JWT previo inválido
  });

  it('token reutilizado, vencido o desconocido: 400 genérico', async () => {
    const { service, issueNew, tokenOf } = setup();
    await issueNew();
    const token = tokenOf();
    await service.accept(token, PASSWORD, null);
    await expect(service.accept(token, PASSWORD, null)).rejects.toThrow(
      INVITATION_INVALID_MESSAGE,
    );
    await expect(
      service.accept('desconocido_desconocido_x', PASSWORD, null),
    ).rejects.toBeInstanceOf(BadRequestException);
    const other = setup();
    await other.issueNew();
    other.service.advance(48 * H);
    await expect(
      other.service.accept(other.tokenOf(), PASSWORD, null),
    ).rejects.toThrow(INVITATION_INVALID_MESSAGE);
  });

  it('membresía creada en paralelo: 409 y se revierte todo (cuenta sigue pendiente)', async () => {
    const { db, service, issueNew, tokenOf } = setup();
    await issueNew();
    db.failOnMembershipInsert = true;
    await expect(
      service.accept(tokenOf(), PASSWORD, null),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(
      db.rows(Usuario).find((u) => u.email_normalized === 'nueva@example.test')
        ?.account_status,
    ).toBe('pending_email');
    expect(db.rows(ClinicInvitation)[0].status).toBe('pending');
  });

  it('si el correo de la cuenta cambió después de emitir, la invitación no sirve', async () => {
    const { db, service, tokenOf } = setup();
    await service.issue(
      11,
      { email: 'bruno@example.test', role_codes: ['dentist'] },
      1,
    );
    db.rows(Usuario)[1].email_normalized = 'otro@example.test';
    await expect(service.accept(tokenOf(), undefined, 2)).rejects.toThrow(
      INVITATION_INVALID_MESSAGE,
    );
    expect(db.rows(ClinicMembership)).toHaveLength(0);
  });

  it('una invitación aceptada no puede revocarse (409)', async () => {
    const { service, tokenOf } = setup();
    const inv = await service.issue(
      11,
      { email: 'bruno@example.test', role_codes: ['dentist'] },
      1,
    );
    await service.accept(tokenOf(), undefined, 2);
    await expect(service.revoke(11, inv.id, 1)).rejects.toThrow(
      'ya fue aceptada',
    );
  });

  it('clínica suspendida al aceptar: 409', async () => {
    const { db, service, issueNew, tokenOf } = setup();
    await issueNew();
    db.rows(Clinic)[0].status = 'suspended';
    await expect(
      service.accept(tokenOf(), PASSWORD, null),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('dos aceptaciones simultáneas: exactamente una prospera', async () => {
    const { db, service, issueNew, tokenOf } = setup();
    await issueNew();
    const token = tokenOf();
    const results = await Promise.allSettled([
      service.accept(token, PASSWORD, null),
      service.accept(token, PASSWORD, null),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(db.rows(ClinicMembership)).toHaveLength(1);
  });
});

describe('Miembros', () => {
  it('lista y revoca: sin borrar, roles revocados, authz_version de membresía y usuario incrementados, auditado', async () => {
    const { db, service, members, tokenOf } = setup();
    await service.issue(
      11,
      { email: 'bruno@example.test', role_codes: ['dentist'] },
      1,
    );
    await service.accept(tokenOf(), undefined, 2);
    const [m] = await members.list(11);
    expect(m).toMatchObject({
      user: { id: 2, nombre: 'Bruno' },
      status: 'active',
      roles: [{ code: 'dentist', status: 'active' }],
    });
    await expect(members.revoke(12, m.membership_id, 1)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(members.revoke(11, m.membership_id, 1)).resolves.toEqual({
      membership_id: m.membership_id,
      status: 'revoked',
    });
    const row = db.rows(ClinicMembership)[0];
    expect(row).toMatchObject({ status: 'revoked', authz_version: 2 });
    expect(row.revoked_at).toBeInstanceOf(Date);
    expect(db.rows(ClinicMembershipRole)[0]).toMatchObject({
      status: 'revoked',
    });
    expect(db.rows(Usuario)[1].authz_version).toBe(3);
    expect(db.rows(SecurityEvent).at(-1)).toMatchObject({
      event_type: 'membership.revoked',
      subject_user_id: 2,
      clinic_id: 11,
    });
    await expect(members.revoke(11, m.membership_id, 1)).resolves.toMatchObject(
      { status: 'revoked' },
    );
    expect(
      db
        .rows(SecurityEvent)
        .filter((e) => e.event_type === 'membership.revoked'),
    ).toHaveLength(1);
    expect(db.rows(ClinicMembership)).toHaveLength(1);
  });
});

describe('SecurityEventsService', () => {
  it('rechaza tipos fuera de la lista y detalles con claves sensibles', async () => {
    const events = new SecurityEventsService();
    const m = new Db().manager(null) as never;
    await expect(
      events.record(m, { event_type: 'x' as never, result: 'success' }),
    ).rejects.toThrow('no admitido');
    await expect(
      events.record(m, {
        event_type: 'invitation.issued',
        result: 'success',
        details: { email: 'a' },
      }),
    ).rejects.toThrow('no permitida');
    await expect(
      events.record(m, {
        event_type: 'invitation.issued',
        result: 'success',
        details: { roles: ['dentist'] },
      }),
    ).resolves.toBeUndefined();
  });
});
