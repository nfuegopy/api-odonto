import {
  BadRequestException,
  ConflictException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import * as bcrypt from 'bcrypt';
import { Usuario } from './entities/usuario.entity';
import { UsuariosService, normalizeAccountEmail } from './usuarios.service';
import {
  RefreshToken,
  REFRESH_TOKEN_DIGEST_PREFIX,
} from '../../auth/entities/refresh-token.entity';
import {
  PasswordResetToken,
  PASSWORD_RESET_TOKEN_DIGEST_PREFIX,
} from '../../auth/entities/password-reset-token.entity';
import { AuthService, digestOpaqueToken } from '../../auth/auth.service';
import { JwtStrategy } from '../../auth/strategies/jwt.strategy';

const password = randomBytes(18).toString('hex');
let hash: string;
beforeAll(async () => {
  hash = await bcrypt.hash(password, 4);
});

// Transactional in-memory model: no DataSource, connections or AppModule.
// A queue models the common user-row lock; it does not validate MySQL locking.
function fixture() {
  let user: any = {
    id: 7,
    email: 'test@example.test',
    email_normalized: 'test@example.test',
    password: hash,
    account_status: 'active',
    email_verified_at: new Date('2026-01-01Z'),
    activo: true,
    authz_version: 4,
    email_version: 1,
    persona_id: 3,
    rol_id: null,
    rol: null,
    persona: { nombre: 'Prueba', apellido: 'Local' },
  };
  const refreshPlain = randomBytes(32).toString('base64url');
  const resetPlain = randomBytes(32).toString('base64url');
  let refresh: any[] = [
    {
      id: 11,
      usuario_id: 7,
      revocado: false,
      token_hash: digestOpaqueToken(REFRESH_TOKEN_DIGEST_PREFIX, refreshPlain),
      expira_en: new Date(Date.now() + 600000),
    },
  ];
  let resets: any[] = [
    {
      id: 12,
      usuario_id: 7,
      usado: false,
      token_hash: digestOpaqueToken(
        PASSWORD_RESET_TOKEN_DIGEST_PREFIX,
        resetPlain,
      ),
      expira_en: new Date(Date.now() + 600000),
    },
  ];
  let queue = Promise.resolve();
  let fail = '';
  const events: string[] = [];
  const matches = (row: any, where: any) =>
    Object.entries(where).every(([key, value]: [string, any]) => {
      if (Buffer.isBuffer(value)) return row[key].equals(value);
      if (value && value.type === 'moreThan') return row[key] > value.value;
      return row[key] === value;
    });
  const tokenRepo = (kind: 'refresh' | 'reset') => ({
    findOne: jest.fn(async ({ where }) => {
      const row = (kind === 'refresh' ? refresh : resets).find((r) =>
        matches(r, where),
      );
      return row ? { ...row } : null;
    }),
    update: jest.fn(async (where, values) => {
      events.push(kind + '.update');
      if (fail === kind + '.update') throw new Error('injected failure');
      let affected = 0;
      for (const row of kind === 'refresh' ? refresh : resets)
        if (matches(row, where)) {
          Object.assign(row, values);
          affected++;
        }
      return { affected };
    }),
    save: jest.fn(async (values) => {
      if (fail === kind + '.save') throw new Error('injected failure');
      (kind === 'refresh' ? refresh : resets).push({
        id: 99,
        revocado: false,
        usado: false,
        ...values,
      });
      return values;
    }),
    delete: jest.fn(async (where) => {
      const rows = kind === 'refresh' ? refresh : resets;
      const kept = rows.filter((row) => !matches(row, where));
      if (kind === 'refresh') refresh = kept;
      else resets = kept;
      return { affected: rows.length - kept.length };
    }),
  });
  const refreshRepo = tokenRepo('refresh'),
    resetRepo = tokenRepo('reset');
  const userRepo: any = {
    findOne: jest.fn(async (options: any) => {
      if (options?.lock) events.push('user.lock');
      return user && (!options?.where || matches(user, options.where))
        ? { ...user }
        : null;
    }),
    findOneOrFail: jest.fn(async () => ({ ...user })),
    findOneBy: jest.fn(async (where: any) =>
      user && matches(user, where) ? { ...user } : null,
    ),
    update: jest.fn(async (_id, values) => {
      events.push('user.update');
      if (fail === 'user.update') throw new Error('injected failure');
      if (!user) return { affected: 0 };
      for (const [key, value] of Object.entries(values))
        user[key] = typeof value === 'function' ? user[key] + 1 : value;
      return { affected: 1 };
    }),
    create: jest.fn((values) => Object.assign(new Usuario(), values)),
    save: jest.fn(async (values: Usuario) => {
      await values.hashPassword();
      return values;
    }),
  };
  const manager: any = {
    getRepository: (entity: any) =>
      entity === Usuario
        ? userRepo
        : entity === RefreshToken
          ? refreshRepo
          : resetRepo,
  };
  userRepo.manager = {
    transaction: jest.fn(async (work) => {
      const previous = queue;
      let unlock!: () => void;
      queue = new Promise<void>((resolve) => {
        unlock = resolve;
      });
      await previous;
      const snapshot = {
        user: { ...user },
        refresh: refresh.map((r) => ({ ...r })),
        resets: resets.map((r) => ({ ...r })),
      };
      try {
        const result = await work(manager);
        events.push('commit');
        return result;
      } catch (error) {
        user = snapshot.user;
        refresh = snapshot.refresh;
        resets = snapshot.resets;
        events.push('rollback');
        throw error;
      } finally {
        unlock();
      }
    }),
  };
  const documents = { findOne: jest.fn().mockResolvedValue(null) };
  const personas = {
    findOne: jest.fn().mockResolvedValue({ id: 3 }),
    create: jest.fn().mockResolvedValue({ id: 3 }),
  };
  const notifications = {
    sendBienvenidaEmail: jest.fn(),
    sendResetPasswordEmail: jest.fn().mockResolvedValue(undefined),
  };
  const users = new UsuariosService(
    userRepo,
    documents as never,
    personas as never,
    notifications as never,
  );
  const jwt = { sign: jest.fn().mockReturnValue('signed.jwt') };
  const auth = new AuthService(
    users,
    jwt as never,
    notifications as never,
    resetRepo as never,
    refreshRepo as never,
  );
  const strategy = new JwtStrategy(
    { getOrThrow: () => randomBytes(32).toString('hex') } as never,
    users,
  );
  return {
    users,
    auth,
    userRepo,
    refreshRepo,
    resetRepo,
    notifications,
    personas,
    manager,
    jwt,
    strategy,
    events,
    refreshPlain,
    resetPlain,
    get user() {
      return user;
    },
    get refresh() {
      return refresh;
    },
    get resets() {
      return resets;
    },
    failAt: (point: string) => {
      fail = point;
    },
  };
}

async function holdUser(f: ReturnType<typeof fixture>) {
  let release!: () => void, entered!: () => void;
  const ready = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const held = f.users.withLockedUser(7, async () => {
    entered();
    await gate;
  });
  await ready;
  return { release, held };
}

describe('C4 user creation and normalized identity', () => {
  it.each([password, `$2b$${password}`])(
    'persists a single bcrypt hash for an input password (case %#)',
    async (plainPassword) => {
      const f = fixture();
      const created = await f.users.create({
        email: 'new@example.test',
        password: plainPassword,
        persona_id: 3,
      });

      expect(f.userRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ password: created.password }),
      );
      expect(created.password).not.toBe(plainPassword);
      await expect(
        bcrypt.compare(plainPassword, created.password),
      ).resolves.toBe(true);
    },
  );

  it('forces pending/unverified/no role despite hostile extra fields; never emails password', async () => {
    const f = fixture();
    const created = await f.users.create({
      email: ' A.B+Campaign@EXAMPLE.TEST ',
      password,
      persona_id: 3,
      rol_id: 1,
      account_status: 'active',
      activo: true,
      email_verified_at: new Date(),
      authz_version: 100,
    } as never);
    expect(created).toMatchObject({
      email: 'a.b+campaign@example.test',
      email_normalized: 'a.b+campaign@example.test',
      account_status: 'pending_email',
      activo: false,
      email_verified_at: null,
      rol_id: null,
      authz_version: 1,
      email_version: 1,
    });
    expect(f.notifications.sendBienvenidaEmail).not.toHaveBeenCalled();
    await expect(f.auth.login(created as never)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
  it.each(['', 'x', 'a b@example.test', 'a@b@c.test', '\u00f1@example.test'])(
    'rejects invalid email %s before writes',
    async (email) => {
      const f = fixture();
      await expect(
        f.users.create({ email, password, persona_id: 3 } as never),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(f.personas.findOne).not.toHaveBeenCalled();
      expect(f.userRepo.save).not.toHaveBeenCalled();
    },
  );
  it('rejects an existing normalized address regardless of casing', async () => {
    const f = fixture();
    await expect(
      f.users.create({
        email: ' TEST@EXAMPLE.TEST ',
        password,
        persona_id: 3,
      } as never),
    ).rejects.toBeInstanceOf(ConflictException);
  });
  it('converts a concurrent database uniqueness rejection into a controlled conflict', async () => {
    const f = fixture();
    f.userRepo.save.mockRejectedValue({
      driverError: { code: 'ER_DUP_ENTRY' },
    });
    await expect(
      f.users.create({
        email: 'new@example.test',
        password,
        persona_id: 3,
      } as never),
    ).rejects.toBeInstanceOf(ConflictException);
  });
  it('supports a person without documents and normalizes legacy automatic creation without assigning a role', async () => {
    const f = fixture();
    const create = jest.spyOn(f.users, 'create');
    const created = await f.users.findOrCreateByEmail('New+Patient@example.test', {
      nombre: 'Prueba',
      documentos: [],
    });
    const [{ password: generatedPassword }] = create.mock.calls[0];

    expect(generatedPassword).toMatch(/^[0-9a-f]{64}$/);
    expect(f.userRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({ password: created.password }),
    );
    expect(created.password).not.toBe(generatedPassword);
    await expect(
      bcrypt.compare(generatedPassword, created.password),
    ).resolves.toBe(true);
    expect(created).toMatchObject({
      email_normalized: 'new+patient@example.test',
      account_status: 'pending_email',
      rol_id: null,
      es_temporal: true,
    });
  });
  it('normalizes login lookup without stripping plus or dots', async () => {
    const f = fixture();
    expect(normalizeAccountEmail(' A.B+X@example.test ')).toBe(
      'a.b+x@example.test',
    );
    await f.users.findByEmail(' TEST@EXAMPLE.TEST ');
    expect(f.userRepo.findOne).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { email_normalized: 'test@example.test' },
      }),
    );
  });
  it('disables Google provisioning even if invoked directly', async () => {
    const f = fixture();
    await expect(
      f.users.findOrCreateGoogleUser({
        email: 'x@example.test',
        nombre: 'X',
        apellido: 'Y',
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(f.personas.create).not.toHaveBeenCalled();
  });
  it.each([
    'activo',
    'account_status',
    'authz_version',
    'email_verified_at',
    'email_normalized',
    'rol_id',
  ])('rejects protected update field %s', async (key) => {
    const f = fixture();
    await expect(
      f.users.update(7, { [key]: true } as never),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(f.userRepo.manager.transaction).not.toHaveBeenCalled();
  });
  it('changing email invalidates verification, old JWT, refresh and reset; remains pending', async () => {
    const f = fixture();
    await f.users.update(7, { email: ' New+Mail@EXAMPLE.TEST ' });
    expect(f.user).toMatchObject({
      email_normalized: 'new+mail@example.test',
      email_verified_at: null,
      account_status: 'pending_email',
      activo: false,
      email_version: 2,
      authz_version: 5,
    });
    expect(f.refresh.every((r) => r.revocado)).toBe(true);
    expect(f.resets.every((r) => r.usado)).toBe(true);
    await expect(
      f.strategy.validate({ sub: 7, authz_version: 4 }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
  it.each(['disabled', 'suspended'])(
    'email change never reactivates %s',
    async (state) => {
      const f = fixture();
      f.user.account_status = state;
      f.user.activo = false;
      await f.users.update(7, { email: 'new@example.test' });
      expect(f.user.account_status).toBe(state);
      expect(f.user.email_verified_at).toBeNull();
    },
  );
});

describe('C4 transactional credential invalidation', () => {
  it.each(['reset', 'change', 'admin'])(
    '%s invalidates earlier JWTs and all refresh/reset tokens',
    async (kind) => {
      const f = fixture();
      const next = randomBytes(18).toString('hex');
      if (kind === 'reset') await f.auth.resetPassword(f.resetPlain, next);
      else if (kind === 'change')
        await f.auth.cambiarPassword(7, password, next);
      else await f.users.update(7, { password: next });
      expect(await bcrypt.compare(next, f.user.password)).toBe(true);
      expect(f.user.authz_version).toBe(5);
      expect(f.refresh.every((r) => r.revocado)).toBe(true);
      expect(f.resets.every((r) => r.usado)).toBe(true);
      expect(f.events.indexOf('user.lock')).toBeLessThan(
        f.events.indexOf('user.update'),
      );
      expect(f.userRepo.manager.transaction).toHaveBeenCalledTimes(1);
      await expect(
        f.strategy.validate({ sub: 7, authz_version: 4 }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      await expect(f.auth.refresh(f.refreshPlain)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      await expect(
        f.auth.resetPassword(f.resetPlain, next),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );
  it.each(['user.update', 'refresh.update', 'reset.update'])(
    'reset rolls back password/version/consumption/revocation at failure %s',
    async (point) => {
      const f = fixture();
      f.failAt(point);
      await expect(
        f.auth.resetPassword(f.resetPlain, randomBytes(18).toString('hex')),
      ).rejects.toThrow('injected failure');
      expect(f.user.password).toBe(hash);
      expect(f.user.authz_version).toBe(4);
      expect(f.refresh[0].revocado).toBe(false);
      expect(f.resets[0].usado).toBe(false);
      expect(f.events).toContain('rollback');
    },
  );
  it('rollback after reset consumption if central password write fails', async () => {
    const f = fixture();
    f.failAt('user.update');
    await expect(
      f.auth.resetPassword(f.resetPlain, password),
    ).rejects.toThrow();
    expect(f.resets[0].usado).toBe(false);
  });
  it('email mutation rolls back when token revocation fails', async () => {
    const f = fixture();
    f.failAt('refresh.update');
    await expect(
      f.users.update(7, { email: 'new@example.test' }),
    ).rejects.toThrow();
    expect(f.user.email_normalized).toBe('test@example.test');
    expect(f.user.authz_version).toBe(4);
    expect(f.user.email_verified_at).not.toBeNull();
  });
  it('refresh consumption rolls back if replacement persistence fails', async () => {
    const f = fixture();
    f.failAt('refresh.save');
    await expect(f.auth.refresh(f.refreshPlain)).rejects.toThrow(
      'injected failure',
    );
    expect(f.refresh).toHaveLength(1);
    expect(f.refresh[0].revocado).toBe(false);
  });
  it('only one of two refresh attempts can win (serialized mock)', async () => {
    const f = fixture();
    const results = await Promise.allSettled([
      f.auth.refresh(f.refreshPlain),
      f.auth.refresh(f.refreshPlain),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);
    expect(f.refresh).toHaveLength(2);
  });
  it('password first: even a refresh discovered before commit cannot issue afterwards', async () => {
    const f = fixture();
    const gate = await holdUser(f);
    const change = f.users.updatePassword(7, hash);
    const rotation = f.auth.refresh(f.refreshPlain);
    // Discovery resolves before the held transaction releases the common user lock.
    await Promise.resolve();
    gate.release();
    await gate.held;
    await change;
    await expect(rotation).rejects.toBeInstanceOf(UnauthorizedException);
    expect(f.jwt.sign).not.toHaveBeenCalled();
    expect(f.refresh.every((r) => r.revocado)).toBe(true);
  });
  it('refresh first: password change revokes the newly rotated refresh and its JWT version', async () => {
    const f = fixture();
    const gate = await holdUser(f);
    const rotation = f.auth.refresh(f.refreshPlain);
    await Promise.resolve();
    const change = f.users.updatePassword(7, hash);
    gate.release();
    await gate.held;
    const issued = await rotation;
    await change;
    expect(issued.refresh_token).toBeDefined();
    expect(f.refresh.every((r) => r.revocado)).toBe(true);
    await expect(
      f.strategy.validate({ sub: 7, authz_version: 4 }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
  it.each(['change', 'admin'])(
    '%s rolls back password/version when refresh revocation fails',
    async (kind) => {
      const f = fixture();
      f.failAt('refresh.update');
      const operation =
        kind === 'change'
          ? f.auth.cambiarPassword(7, password, password)
          : f.users.update(7, { password });
      await expect(operation).rejects.toThrow('injected failure');
      expect(f.user.password).toBe(hash);
      expect(f.user.authz_version).toBe(4);
      expect(f.refresh[0].revocado).toBe(false);
    },
  );
  it('two reset attempts cannot both consume the same token (serialized mock)', async () => {
    const f = fixture();
    const results = await Promise.allSettled([
      f.auth.resetPassword(f.resetPlain, password),
      f.auth.resetPassword(f.resetPlain, password),
    ]);
    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1);
    expect(
      results.filter((result) => result.status === 'rejected'),
    ).toHaveLength(1);
    expect(f.user.authz_version).toBe(5);
  });
  it('login does not return credentials if refresh persistence fails', async () => {
    const f = fixture();
    f.failAt('refresh.save');
    await expect(f.auth.login({ ...f.user })).rejects.toThrow(
      'injected failure',
    );
    expect(f.refresh).toHaveLength(1);
    expect(f.events).toContain('rollback');
  });
  it('reset-email issuance does not deliver before a failed transaction commits', async () => {
    const f = fixture();
    f.failAt('reset.save');
    await expect(f.auth.forgotPassword(f.user.email)).rejects.toThrow(
      'injected failure',
    );
    expect(f.resets).toHaveLength(1);
    expect(f.resets[0].usado).toBe(false);
    expect(f.notifications.sendResetPasswordEmail).not.toHaveBeenCalled();
  });
  it('a reset request discovered before password change cannot issue after that change', async () => {
    const f = fixture();
    const gate = await holdUser(f);
    const change = f.users.updatePassword(7, hash);
    const forgot = f.auth.forgotPassword(f.user.email);
    await Promise.resolve();
    gate.release();
    await gate.held;
    await change;
    await forgot;
    expect(f.notifications.sendResetPasswordEmail).not.toHaveBeenCalled();
    expect(f.resets.every((row) => row.usado)).toBe(true);
  });
});
