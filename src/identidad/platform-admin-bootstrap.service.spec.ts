import {
  BOOTSTRAP_ERRORS,
  BootstrapRejected,
  normalizeBootstrapEmail,
  parseBootstrapArgs,
  runBootstrap,
  type BootstrapExecutor,
} from './platform-admin-bootstrap.service';
import {
  bootstrapConnectionConfig,
  main,
} from './cli/bootstrap-platform-admin';
import type { BootstrapConnection } from './cli/bootstrap-platform-admin';

/* Base simulada: entiende exactamente las sentencias del bootstrap. */
interface User {
  id: number;
  email_normalized: string;
  account_status: string;
  email_verified_at: Date | null;
  authz_version: number;
}
interface Assignment {
  user_id: number;
  role_id: number;
  status: string;
}

const DB = 'odontologia_api_test';

interface TxContext {
  undo: Array<() => unknown>;
  release: (() => void) | null;
}

class FakeDb implements BootstrapExecutor {
  database = DB;
  tz = '+00:00';
  tables = 3;
  migration = 1;
  roles: Array<{ id: number; code: string }> = [
    { id: 1, code: 'platform_admin' },
  ];
  users: User[] = [];
  assignments: Assignment[] = [];
  log: string[] = [];
  /** Mutex que simula FOR UPDATE sobre la fila del rol. */
  private roleLock: Promise<void> = Promise.resolve();
  private readonly main: TxContext = { undo: [], release: null };
  failUpdate = false;

  /** Otra conexión con su propia transacción (undo-log y bloqueo propios). */
  connection(): BootstrapExecutor {
    const ctx: TxContext = { undo: [], release: null };
    return { query: (sql, params) => this.query(sql, params, ctx) };
  }

  addUser(patch: Partial<User> = {}): User {
    const u: User = {
      id: this.users.length + 10,
      email_normalized: 'admin@example.test',
      account_status: 'active',
      email_verified_at: new Date('2026-12-01T00:00:00Z'),
      authz_version: 3,
      ...patch,
    };
    this.users.push(u);
    return u;
  }

  async query(
    sql: string,
    params: readonly unknown[] = [],
    ctx: TxContext = this.main,
  ): Promise<unknown> {
    this.log.push(sql);
    const p = params as unknown[];
    if (sql.startsWith('SET time_zone')) return [];
    if (sql.startsWith('SELECT DATABASE()'))
      return [{ db: this.database, tz: this.tz }];
    if (sql.includes('information_schema.tables'))
      return [{ total: this.tables }];
    if (sql.includes('FROM migrations')) return [{ total: this.migration }];
    if (sql === 'START TRANSACTION') {
      ctx.undo = [];
      return [];
    }
    if (sql === 'COMMIT' || sql === 'ROLLBACK') {
      if (sql === 'ROLLBACK') for (const fn of ctx.undo.reverse()) fn();
      ctx.undo = [];
      ctx.release?.();
      ctx.release = null;
      return [];
    }
    if (sql.startsWith('SELECT id FROM platform_roles')) {
      if (sql.endsWith('FOR UPDATE')) {
        const previous = this.roleLock;
        this.roleLock = new Promise<void>((r) => (ctx.release = r));
        await previous;
        await new Promise((r) => setImmediate(r));
      }
      return this.roles
        .filter((r) => r.code === p[0])
        .map((r) => ({ id: r.id }));
    }
    if (sql.includes("role_id = ? AND status = 'active'"))
      return [
        {
          total: this.assignments.filter(
            (a) => a.role_id === p[0] && a.status === 'active',
          ).length,
        },
      ];
    if (sql.startsWith('SELECT id, account_status'))
      return this.users
        .filter((u) => u.email_normalized === p[0])
        .map((u) => ({ ...u }));
    if (sql.includes('WHERE user_id = ? AND role_id = ?'))
      return [
        {
          total: this.assignments.filter(
            (a) => a.user_id === p[0] && a.role_id === p[1],
          ).length,
        },
      ];
    if (sql.startsWith('INSERT INTO user_platform_roles')) {
      const row = {
        user_id: p[0] as number,
        role_id: p[1] as number,
        status: 'active',
      };
      this.assignments.push(row);
      ctx.undo.push(() =>
        this.assignments.splice(this.assignments.indexOf(row), 1),
      );
      return { affectedRows: 1 };
    }
    if (sql.startsWith('UPDATE usuarios SET authz_version')) {
      const u = this.users.find(
        (x) => x.id === p[0] && x.authz_version === p[1],
      );
      if (!u || this.failUpdate) return { affectedRows: 0 };
      u.authz_version += 1;
      ctx.undo.push(() => (u.authz_version -= 1));
      return { affectedRows: 1 };
    }
    throw new Error(`SQL inesperado: ${sql}`);
  }
}

const yes = () => Promise.resolve(true);
const apply = {
  mode: 'apply' as const,
  email: 'admin@example.test',
  database: DB,
};

function deps(confirm = yes) {
  const audit: string[] = [];
  return {
    audit,
    deps: {
      confirmEmail: confirm,
      audit: (l: string) => audit.push(l),
      now: () => new Date('2026-12-06T12:00:00.000Z'),
    },
  };
}

describe('parseBootstrapArgs', () => {
  it('defaults to dry-run and normalizes the email', () => {
    expect(parseBootstrapArgs(['--email= Admin@Example.TEST '])).toEqual({
      mode: 'dry-run',
      email: 'admin@example.test',
    });
  });

  it.each([
    [[], 'Falta --email'],
    [['--email=x@example.test', '--apply'], 'exige --database'],
    [
      [
        '--email=x@example.test',
        '--apply',
        `--database=${DB}`,
        '--confirm=otra',
      ],
      'no coinciden',
    ],
    [['--email=x@example.test', '--apply', '--check'], 'un solo modo'],
    [['--email=x@example.test', '--password=x'], 'no reconocido'],
    [['--email=no-es-correo'], 'Correo inválido'],
    [
      [
        '--email=x@example.test',
        '--check',
        '--database=a;drop',
        '--confirm=a;drop',
      ],
      'no permitido',
    ],
  ])('rejects %j', (argv, message) => {
    expect(() => parseBootstrapArgs(argv)).toThrow(message);
  });

  it('keeps plus aliases and dots (no Gmail-specific rewriting)', () => {
    expect(normalizeBootstrapEmail('A.B+admin@Example.test')).toBe(
      'a.b+admin@example.test',
    );
  });
});

describe('runBootstrap', () => {
  it('assigns platform_admin, bumps authz_version and audits without the email', async () => {
    const db = new FakeDb();
    const user = db.addUser();
    const { deps: d, audit } = deps();
    await expect(runBootstrap(db, apply, d)).resolves.toEqual({
      outcome: 'assigned',
      userId: user.id,
      roleId: 1,
    });
    expect(db.assignments).toEqual([
      { user_id: user.id, role_id: 1, status: 'active' },
    ]);
    expect(db.users[0].authz_version).toBe(4);
    expect(audit).toHaveLength(1);
    expect(JSON.parse(audit[0])).toEqual({
      event: 'platform_admin.bootstrap',
      result: 'assigned',
      user_id: user.id,
      role_id: 1,
      database: DB,
      at: '2026-12-06T12:00:00.000Z',
    });
    expect(audit[0]).not.toContain('example.test');
    // Bloqueos dentro de la transacción y ningún DML fuera de ella.
    const start = db.log.indexOf('START TRANSACTION');
    expect(db.log.slice(start + 1, start + 2)[0]).toMatch(/FOR UPDATE$/);
    expect(db.log.filter((s) => /FOR UPDATE$/.test(s))).toHaveLength(2);
  });

  it('is idempotent: with an active admin it changes nothing, even for another user', async () => {
    const db = new FakeDb();
    db.addUser();
    await runBootstrap(db, apply, deps().deps);
    db.addUser({ email_normalized: 'otro@example.test' });
    const { deps: d, audit } = deps();
    await expect(
      runBootstrap(db, { ...apply, email: 'otro@example.test' }, d),
    ).resolves.toEqual({ outcome: 'already_bootstrapped', roleId: 1 });
    expect(db.assignments).toHaveLength(1);
    expect(db.users[1].authz_version).toBe(3);
    expect(audit).toHaveLength(0);
  });

  it.each([
    ['missing user', {}, false, BOOTSTRAP_ERRORS.noUser],
    [
      'pending account',
      { account_status: 'pending_email', email_verified_at: null },
      true,
      BOOTSTRAP_ERRORS.notActive,
    ],
    [
      'suspended account',
      { account_status: 'suspended' },
      true,
      BOOTSTRAP_ERRORS.notActive,
    ],
    [
      'unverified email',
      { email_verified_at: null },
      true,
      BOOTSTRAP_ERRORS.notVerified,
    ],
  ])('rejects %s without writing', async (_label, patch, create, message) => {
    const db = new FakeDb();
    if (create) db.addUser(patch as Partial<User>);
    await expect(runBootstrap(db, apply, deps().deps)).rejects.toThrow(
      new BootstrapRejected(message),
    );
    expect(db.assignments).toHaveLength(0);
    expect(db.log).toContain('ROLLBACK');
    expect(db.log).not.toContain('COMMIT');
  });

  it('does not reactivate a revoked assignment', async () => {
    const db = new FakeDb();
    const u = db.addUser();
    db.assignments.push({ user_id: u.id, role_id: 1, status: 'revoked' });
    await expect(runBootstrap(db, apply, deps().deps)).rejects.toThrow(
      BOOTSTRAP_ERRORS.revokedAssignment,
    );
    expect(db.assignments[0].status).toBe('revoked');
  });

  it('requires the role catalog (V1-1 seeds)', async () => {
    const db = new FakeDb();
    db.roles = [];
    db.addUser();
    await expect(runBootstrap(db, apply, deps().deps)).rejects.toThrow(
      BOOTSTRAP_ERRORS.noRole,
    );
  });

  it('rolls back the assignment when the authz_version bump loses a race', async () => {
    const db = new FakeDb();
    db.addUser();
    db.failUpdate = true;
    await expect(runBootstrap(db, apply, deps().deps)).rejects.toThrow(
      BOOTSTRAP_ERRORS.versionRace,
    );
    expect(db.assignments).toHaveLength(0);
    expect(db.users[0].authz_version).toBe(3);
  });

  it('aborts before any transaction when the typed confirmation does not match', async () => {
    const db = new FakeDb();
    db.addUser();
    await expect(
      runBootstrap(db, apply, deps(() => Promise.resolve(false)).deps),
    ).rejects.toThrow('Confirmación');
    expect(db.log).not.toContain('START TRANSACTION');
  });

  it.each([
    [
      'another database',
      (db: FakeDb) => (db.database = 'odontologia_api_dev'),
      'distinta',
    ],
    ['non-UTC session', (db: FakeDb) => (db.tz = 'SYSTEM'), 'UTC'],
    ['missing tables', (db: FakeDb) => (db.tables = 2), 'Faltan tablas'],
    [
      'missing migration 04',
      (db: FakeDb) => (db.migration = 0),
      'migración 04',
    ],
  ])('preflight refuses %s', async (_label, mutate, message) => {
    const db = new FakeDb();
    db.addUser();
    mutate(db);
    await expect(runBootstrap(db, apply, deps().deps)).rejects.toThrow(message);
    expect(db.log).not.toContain('START TRANSACTION');
  });

  it('check mode only reads', async () => {
    const db = new FakeDb();
    const u = db.addUser();
    await expect(
      runBootstrap(db, { ...apply, mode: 'check' }, deps().deps),
    ).resolves.toEqual({ outcome: 'eligible', roleId: 1, userId: u.id });
    expect(db.log.some((s) => /^(INSERT|UPDATE|START)/.test(s))).toBe(false);
  });

  it('two concurrent applies for different users: exactly one admin', async () => {
    const db = new FakeDb();
    db.addUser();
    db.addUser({ email_normalized: 'b@example.test' });
    const results = await Promise.all([
      runBootstrap(db.connection(), apply, deps().deps),
      runBootstrap(
        db.connection(),
        { ...apply, email: 'b@example.test' },
        deps().deps,
      ),
    ]);
    expect(results.map((r) => r.outcome).sort()).toEqual([
      'already_bootstrapped',
      'assigned',
    ]);
    expect(db.assignments).toHaveLength(1);
  });
});

describe('CLI', () => {
  it('dry-run never connects', async () => {
    const connector = jest.fn();
    const lines: string[] = [];
    await expect(
      main(['--email=admin@example.test'], {}, connector, yes, (l) =>
        lines.push(l),
      ),
    ).resolves.toEqual({ outcome: 'planned' });
    expect(connector).not.toHaveBeenCalled();
    expect(lines.join('\n')).toContain('sin conexión');
  });

  it('reads credentials only from BOOTSTRAP_DB_* and refuses root', () => {
    expect(() => bootstrapConnectionConfig({}, DB)).toThrow(
      'BOOTSTRAP_DB_USER',
    );
    expect(() =>
      bootstrapConnectionConfig(
        { BOOTSTRAP_DB_USER: 'root', BOOTSTRAP_DB_PASSWORD: 'x' },
        DB,
      ),
    ).toThrow('root');
    expect(
      bootstrapConnectionConfig(
        { BOOTSTRAP_DB_USER: 'u', BOOTSTRAP_DB_PASSWORD: 'p' },
        DB,
      ),
    ).toMatchObject({
      host: '127.0.0.1',
      port: 3306,
      username: 'u',
      password: 'p',
      database: DB,
      extra: { connectionLimit: 1, idleTimeout: 10_000 },
    });
  });

  it('apply runs through the connector and always closes it', async () => {
    const db = new FakeDb();
    db.addUser();
    const close = jest.fn(() => Promise.resolve());
    const conn: BootstrapConnection = {
      query: (s, p) => db.query(s, p),
      close,
    };
    const lines: string[] = [];
    await main(
      [
        '--apply',
        '--email=admin@example.test',
        `--database=${DB}`,
        `--confirm=${DB}`,
      ],
      { BOOTSTRAP_DB_USER: 'u', BOOTSTRAP_DB_PASSWORD: 'p' },
      () => Promise.resolve(conn),
      yes,
      (l) => lines.push(l),
    );
    expect(db.assignments).toHaveLength(1);
    expect(close).toHaveBeenCalledTimes(1);
    expect(lines.some((l) => l.includes('platform_admin.bootstrap'))).toBe(
      true,
    );
  });
});
