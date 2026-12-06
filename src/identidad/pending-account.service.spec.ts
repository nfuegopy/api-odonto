import * as bcrypt from 'bcrypt';
import {
  PENDING_ACCOUNT_ERRORS,
  PendingAccountRejected,
  parsePendingAccountArgs,
  runPendingAccount,
  type PendingAccountOptions,
} from './pending-account.service';
import { digestVerificationToken } from './email-verification.service';
import type { BootstrapExecutor } from './platform-admin-bootstrap.service';
import { localMailConfig, main } from './cli/create-pending-account';

const DB = 'odontologia_api_test';
const FRONT = 'http://127.0.0.1:8100';

interface UserRow {
  id: number;
  email: string;
  email_normalized: string;
  password: string;
  persona_id: number;
  rol_id: null;
  account_status: string;
  activo: number;
  email_verified_at: Date | null;
  email_version: number;
  authz_version: number;
}
interface TokenRow {
  id: number;
  user_id: number;
  email_normalized: string;
  email_version: number;
  token_hash: Buffer;
  active_slot: 1 | null;
  created_at: Date;
  expires_at: Date;
  consumed_at: Date | null;
  revoked_at: Date | null;
}

/** Base simulada que entiende exactamente las sentencias de V1-2a. */
class FakeDb implements BootstrapExecutor {
  database = DB;
  personas: Array<{ id: number; nombre: string; apellido: string }> = [];
  users: UserRow[] = [];
  tokens: TokenRow[] = [];
  log: string[] = [];
  private undo: Array<() => void> = [];
  private seq = 100;

  query(sql: string, params: readonly unknown[] = []): Promise<unknown> {
    this.log.push(sql);
    const p = params as unknown[];
    const ok = (v: unknown) => Promise.resolve(v);
    if (sql.startsWith('SET time_zone')) return ok([]);
    if (sql.startsWith('SELECT DATABASE()'))
      return ok([{ db: this.database, tz: '+00:00' }]);
    if (sql.includes('information_schema.tables')) return ok([{ total: 3 }]);
    if (sql.includes('FROM migrations')) return ok([{ total: 1 }]);
    if (sql === 'START TRANSACTION') {
      this.undo = [];
      return ok([]);
    }
    if (sql === 'COMMIT') {
      this.undo = [];
      return ok([]);
    }
    if (sql === 'ROLLBACK') {
      for (const fn of this.undo.reverse()) fn();
      this.undo = [];
      return ok([]);
    }
    if (sql.startsWith('SELECT u.id, u.account_status')) {
      return ok(
        this.users
          .filter((u) => u.email_normalized === p[0])
          .map((u) => ({
            id: u.id,
            account_status: u.account_status,
            email_version: u.email_version,
            nombre: this.personas.find((x) => x.id === u.persona_id)?.nombre,
          })),
      );
    }
    if (sql.startsWith('INSERT INTO personas')) {
      const row = {
        id: ++this.seq,
        nombre: p[0] as string,
        apellido: p[1] as string,
      };
      this.personas.push(row);
      this.undo.push(() => this.personas.splice(this.personas.indexOf(row), 1));
      return ok({ insertId: row.id, affectedRows: 1 });
    }
    if (sql.startsWith('INSERT INTO usuarios')) {
      if (this.users.some((u) => u.email_normalized === p[1]))
        return Promise.reject(
          Object.assign(new Error('dup'), { code: 'ER_DUP_ENTRY' }),
        );
      const row: UserRow = {
        id: ++this.seq,
        email: p[0] as string,
        email_normalized: p[1] as string,
        password: p[2] as string,
        persona_id: p[3] as number,
        rol_id: null,
        account_status: 'pending_email',
        activo: 0,
        email_verified_at: null,
        email_version: 1,
        authz_version: 1,
      };
      this.users.push(row);
      this.undo.push(() => this.users.splice(this.users.indexOf(row), 1));
      return ok({ insertId: row.id, affectedRows: 1 });
    }
    if (sql.startsWith('INSERT INTO email_verification_tokens')) {
      if (this.tokens.some((t) => t.user_id === p[0] && t.active_slot === 1))
        return Promise.reject(
          Object.assign(new Error('slot'), { code: 'ER_DUP_ENTRY' }),
        );
      const row: TokenRow = {
        id: ++this.seq,
        user_id: p[0] as number,
        email_normalized: p[1] as string,
        email_version: p[2] as number,
        token_hash: p[3] as Buffer,
        active_slot: 1,
        created_at: p[4] as Date,
        expires_at: p[5] as Date,
        consumed_at: null,
        revoked_at: null,
      };
      this.tokens.push(row);
      this.undo.push(() => this.tokens.splice(this.tokens.indexOf(row), 1));
      return ok({ insertId: row.id, affectedRows: 1 });
    }
    if (sql.startsWith('UPDATE email_verification_tokens SET revoked_at')) {
      const byId = sql.includes('WHERE id = ?');
      const hit = this.tokens.filter(
        (t) =>
          (byId ? t.id === p[1] : t.user_id === p[1]) &&
          t.consumed_at === null &&
          t.revoked_at === null,
      );
      for (const t of hit) {
        const before = { ...t };
        t.revoked_at = p[0] as Date;
        t.active_slot = null;
        this.undo.push(() => Object.assign(t, before));
      }
      return ok({ affectedRows: hit.length });
    }
    return Promise.reject(new Error(`SQL inesperado: ${sql}`));
  }
}

const create: PendingAccountOptions = {
  mode: 'create',
  email: 'ana@example.test',
  nombre: 'Ana',
  apellido: 'Prueba',
  database: DB,
};

function harness(overrides: Partial<{ fail: boolean; front: string }> = {}) {
  const db = new FakeDb();
  const sent: Array<{
    to: string;
    subject: string;
    html: string;
    text: string;
  }> = [];
  const lines: string[] = [];
  let n = 0;
  const deps = {
    mailer: {
      send: jest.fn((mail: (typeof sent)[number]) => {
        if (overrides.fail) return Promise.reject(new Error('smtp caído'));
        sent.push(mail);
        return Promise.resolve();
      }),
    },
    frontendUrl: overrides.front ?? FRONT,
    now: () => new Date('2026-12-06T12:00:00.000Z'),
    generateToken: () => `tok${++n}`.padEnd(43, 'x'),
    log: (l: string) => lines.push(l),
  };
  return { db, sent, lines, deps };
}

describe('parsePendingAccountArgs', () => {
  it('defaults to dry-run and requires names for create', () => {
    expect(
      parsePendingAccountArgs([
        '--email=Ana@Example.test',
        '--nombre= Ana ',
        '--apellido=P',
      ]),
    ).toEqual({
      mode: 'dry-run',
      email: 'ana@example.test',
      nombre: 'Ana',
      apellido: 'P',
    });
    expect(() => parsePendingAccountArgs(['--email=a@example.test'])).toThrow(
      '--nombre',
    );
  });

  it.each([
    [['--email=a@example.test', '--resend'], 'exige --database'],
    [
      ['--email=a@example.test', '--resend', `--database=${DB}`, '--confirm=x'],
      'no coinciden',
    ],
    [['--email=a@example.test', '--password=x'], 'no reconocido'],
    [['--email=a@example.test', '--create', '--resend'], 'un solo modo'],
  ])('rejects %j', (argv, msg) => {
    expect(() => parsePendingAccountArgs(argv)).toThrow(msg);
  });

  it('resend needs no names', () => {
    expect(
      parsePendingAccountArgs([
        '--resend',
        '--email=a@example.test',
        `--database=${DB}`,
        `--confirm=${DB}`,
      ]),
    ).toEqual({ mode: 'resend', email: 'a@example.test', database: DB });
  });
});

describe('runPendingAccount --create', () => {
  it('creates persona + pending user with an unusable password + hashed token, then mails an activation link', async () => {
    const { db, sent, lines, deps } = harness();
    await expect(runPendingAccount(db, create, deps)).resolves.toMatchObject({
      outcome: 'created',
      mailed: true,
    });
    expect(db.personas).toEqual([
      { id: 101, nombre: 'Ana', apellido: 'Prueba' },
    ]);
    const u = db.users[0];
    expect(u).toMatchObject({
      email: 'ana@example.test',
      email_normalized: 'ana@example.test',
      account_status: 'pending_email',
      activo: 0,
      email_verified_at: null,
      rol_id: null,
    });
    // Contraseña inutilizable: hash bcrypt real, no vacía ni predecible.
    expect(u.password).toMatch(/^\$2[aby]\$10\$/);
    expect(await bcrypt.compare('', u.password)).toBe(false);

    const token = 'tok1'.padEnd(43, 'x');
    const t = db.tokens[0];
    expect(t.token_hash.equals(digestVerificationToken(token))).toBe(true);
    expect(t.expires_at.getTime() - t.created_at.getTime()).toBe(
      24 * 60 * 60 * 1000,
    );

    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe('ana@example.test');
    expect(sent[0].text).toContain(`${FRONT}/activar-cuenta#token=${token}`);
    expect(sent[0].subject).toContain('Activá tu cuenta');
    // Auditoría sin correo ni token.
    expect(lines.join('\n')).not.toContain(token);
    expect(lines.join('\n')).not.toContain('ana@example.test');
    expect(JSON.parse(lines[0])).toMatchObject({
      event: 'account.activation.created',
      user_id: u.id,
    });
    // Ninguna sentencia toca roles, plataforma ni membresías.
    expect(db.log.join('\n')).not.toMatch(
      /platform|clinic_|rol_id = |user_platform_roles/,
    );
  });

  it('never duplicates an existing account (no writes, no mail)', async () => {
    const { db, sent, deps } = harness();
    await runPendingAccount(db, create, deps);
    await expect(
      runPendingAccount(db, { ...create, nombre: 'Otra' }, deps),
    ).rejects.toThrow(
      new PendingAccountRejected(PENDING_ACCOUNT_ERRORS.exists),
    );
    expect(db.users).toHaveLength(1);
    expect(db.personas).toHaveLength(1);
    expect(sent).toHaveLength(1);
  });

  it('a mail failure revokes that token and reports mailed=false', async () => {
    const { db, lines, deps } = harness({ fail: true });
    await expect(runPendingAccount(db, create, deps)).resolves.toMatchObject({
      mailed: false,
    });
    expect(db.tokens[0]).toMatchObject({ active_slot: null });
    expect(db.tokens[0].revoked_at).toBeInstanceOf(Date);
    expect(lines.join('\n')).not.toContain('smtp caído');
  });

  it('refuses before touching the database when the frontend URL is missing or unsafe', async () => {
    for (const front of ['', 'javascript:alert(1)']) {
      const { db, deps } = harness({ front });
      await expect(runPendingAccount(db, create, deps)).rejects.toThrow(
        PENDING_ACCOUNT_ERRORS.noUrl,
      );
      expect(db.log).toHaveLength(0);
    }
  });

  it('refuses another database', async () => {
    const { db, deps } = harness();
    db.database = 'odontologia_api_dev';
    await expect(runPendingAccount(db, create, deps)).rejects.toThrow(
      'distinta',
    );
    expect(db.log).not.toContain('START TRANSACTION');
  });
});

describe('runPendingAccount --resend', () => {
  it('rotates the token of a pending account and mails again', async () => {
    const { db, sent, deps } = harness();
    await runPendingAccount(db, create, deps);
    await runPendingAccount(
      db,
      { mode: 'resend', email: 'ana@example.test', database: DB },
      deps,
    );
    expect(db.tokens).toHaveLength(2);
    expect(db.tokens[0].active_slot).toBeNull();
    expect(db.tokens[1].active_slot).toBe(1);
    expect(sent).toHaveLength(2);
    expect(sent[1].html).toContain('Ana');
  });

  it.each([
    ['unknown account', null, PENDING_ACCOUNT_ERRORS.noUser],
    ['already active account', 'active', PENDING_ACCOUNT_ERRORS.notPending],
    ['suspended account', 'suspended', PENDING_ACCOUNT_ERRORS.notPending],
  ])('rejects %s without changes', async (_l, status, msg) => {
    const { db, deps } = harness();
    if (status) {
      await runPendingAccount(db, create, deps);
      db.users[0].account_status = status;
    }
    const before = db.tokens.length;
    await expect(
      runPendingAccount(
        db,
        { mode: 'resend', email: 'ana@example.test', database: DB },
        deps,
      ),
    ).rejects.toThrow(msg);
    expect(db.tokens).toHaveLength(before);
  });
});

describe('CLI create-pending-account', () => {
  it('dry-run never connects nor mails', async () => {
    const connector = jest.fn();
    const mailer = jest.fn();
    await expect(
      main(
        ['--email=a@example.test', '--nombre=A', '--apellido=B'],
        {},
        connector,
        mailer,
        () => undefined,
      ),
    ).resolves.toEqual({ outcome: 'planned' });
    expect(connector).not.toHaveBeenCalled();
    expect(mailer).not.toHaveBeenCalled();
  });

  it('only allows a loopback SMTP host (no real mail yet)', () => {
    expect(localMailConfig({})).toEqual({
      host: '127.0.0.1',
      port: 1125,
      from: 'no-reply@odontologia.invalid',
    });
    expect(() =>
      localMailConfig({ BOOTSTRAP_MAIL_HOST: 'smtp.hostinger.com' }),
    ).toThrow('loopback');
    expect(() => localMailConfig({ BOOTSTRAP_MAIL_PORT: 'x' })).toThrow('PORT');
  });

  it('create runs through the connector and closes it', async () => {
    const { db, sent } = harness();
    const close = jest.fn(() => Promise.resolve());
    await main(
      [
        '--create',
        '--email=ana@example.test',
        '--nombre=Ana',
        '--apellido=P',
        `--database=${DB}`,
        `--confirm=${DB}`,
      ],
      {
        BOOTSTRAP_DB_USER: 'u',
        BOOTSTRAP_DB_PASSWORD: 'p',
        BOOTSTRAP_FRONTEND_URL: FRONT,
      },
      () => Promise.resolve({ query: (s, p) => db.query(s, p), close }),
      () =>
        Promise.resolve({
          send: (m) => {
            sent.push(m);
            return Promise.resolve();
          },
        }),
      () => undefined,
    );
    expect(db.users).toHaveLength(1);
    expect(sent).toHaveLength(1);
    expect(close).toHaveBeenCalledTimes(1);
  });
});
