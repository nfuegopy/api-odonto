import {
  BadRequestException,
  ExecutionContext,
  HttpStatus,
  NotFoundException,
  UnprocessableEntityException,
  ValidationPipe,
} from '@nestjs/common';
import { GUARDS_METADATA, HTTP_CODE_METADATA } from '@nestjs/common/constants';
import { ConfigService } from '@nestjs/config';
import { FindOperator } from 'typeorm';
import * as bcrypt from 'bcrypt';
import {
  EmailVerificationService,
  VERIFICATION_INVALID_MESSAGE,
  buildVerificationUrl,
  digestVerificationToken,
  resolveVerificationTtlMs,
} from './email-verification.service';
import { EmailVerificationToken } from './entities/email-verification-token.entity';
import { Usuario } from '../gestion/usuarios/entities/usuario.entity';
import { Persona } from '../gestion/personas/entities/persona.entity';
import { UsuariosService } from '../gestion/usuarios/usuarios.service';
import {
  NotificationsService,
  escapeHtml,
} from '../common/notifications/notifications.service';
import { AuthController } from '../auth/auth.controller';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  PRIVILEGE_FIELDS,
  RejectPrivilegeFieldsGuard,
} from '../auth/guards/reject-privilege-fields.guard';
import {
  PUBLIC_REGISTRATION_FLAG,
  PublicRegistrationGuard,
  isPublicRegistrationEnabled,
} from '../auth/guards/public-registration.guard';
import {
  ConfirmEmailDto,
  RegisterDto,
  ResendVerificationDto,
} from '../auth/dto/register.dto';

jest.mock('../common/guards/menu-rol.guard', () => ({
  MenuRolGuard: class {},
}));

/* ------------------------------------------------------------------ */
/* Doble en memoria: transacciones con undo-log, bloqueo por usuario,  */
/* UNIQUE de usuarios (correo) y de tokens (hash, slot activo).        */
/* ------------------------------------------------------------------ */

type Row = Record<string, unknown>;
const dup = () => Object.assign(new Error('dup'), { code: 'ER_DUP_ENTRY' });

function matches(row: Row, where: Row): boolean {
  return Object.entries(where).every(([k, cond]) => {
    const v = row[k];
    if (cond instanceof FindOperator) {
      const op = cond as FindOperator<unknown>;
      switch (op.type) {
        case 'isNull':
          return v === null || v === undefined;
        case 'not':
          return v !== op.value;
        case 'moreThanOrEqual':
          return (v as Date).getTime() >= (op.value as Date).getTime();
        default:
          throw new Error(`operador no soportado ${op.type}`);
      }
    }
    if (Buffer.isBuffer(cond)) return Buffer.isBuffer(v) && cond.equals(v);
    return v === cond;
  });
}

class Db {
  personas: Row[] = [];
  usuarios: Row[] = [];
  tokens: Row[] = [];
  private seq = { personas: 0, usuarios: 0, tokens: 0 };
  private locks = new Map<number, Promise<void>>();
  failNextUserInsert = false;
  failUserUpdate = false;
  failPasswordUpdate = false;

  private table(entity: unknown): 'personas' | 'usuarios' | 'tokens' {
    if (entity === Persona) return 'personas';
    if (entity === Usuario) return 'usuarios';
    if (entity === EmailVerificationToken) return 'tokens';
    throw new Error('entidad no soportada');
  }

  private checkUnique(name: string, row: Row) {
    if (name === 'usuarios') {
      if (this.failNextUserInsert) {
        this.failNextUserInsert = false;
        throw dup();
      }
      if (
        this.usuarios.some(
          (u) => u !== row && u.email_normalized === row.email_normalized,
        )
      )
        throw dup();
    }
    if (name === 'tokens') {
      for (const t of this.tokens) {
        if (t === row) continue;
        if ((t.token_hash as Buffer).equals(row.token_hash as Buffer))
          throw dup();
        if (
          row.active_slot === 1 &&
          t.active_slot === 1 &&
          t.user_id === row.user_id &&
          t.purpose === row.purpose
        )
          throw dup();
      }
    }
  }

  repo(entity: unknown, undo: Array<() => void> | null) {
    const name = this.table(entity);
    const rows = () => this[name];
    return {
      create: (data: Row) =>
        entity === Usuario ? Object.assign(new Usuario(), data) : { ...data },
      save: async (data: Row) => {
        if (entity === Usuario && !data.id)
          await (data as unknown as Usuario).hashPassword();
        const row = { ...data, id: ++this.seq[name] };
        this.checkUnique(name, row);
        rows().push(row);
        undo?.push(() => rows().splice(rows().indexOf(row), 1));
        return { ...row };
      },
      update: (where: Row, patch: Row) => {
        if (name === 'usuarios' && undo && this.failUserUpdate)
          return Promise.resolve({ affected: 0 });
        const hit = rows().filter((r) => matches(r, where));
        for (const r of hit) {
          const before = { ...r };
          Object.assign(r, patch);
          try {
            this.checkUnique(name, r);
          } catch (e) {
            Object.assign(r, before);
            throw e;
          }
          undo?.push(() => Object.assign(r, before));
        }
        return Promise.resolve({ affected: hit.length });
      },
      findOne: ({ where }: { where: Row }) => {
        const r = rows().find((x) => matches(x, where));
        return Promise.resolve(r ? { ...r } : null);
      },
      find: ({
        where,
        order,
      }: {
        where: Row;
        order?: Record<string, 'ASC' | 'DESC'>;
      }) => {
        const out = rows()
          .filter((x) => matches(x, where))
          .map((x) => ({ ...x }));
        if (order?.created_at === 'DESC')
          out.sort(
            (a, b) =>
              (b.created_at as Date).getTime() -
              (a.created_at as Date).getTime(),
          );
        return Promise.resolve(out);
      },
    };
  }

  async transaction<T>(work: (m: unknown) => Promise<T>): Promise<T> {
    const undo: Array<() => void> = [];
    const manager = { getRepository: (e: unknown) => this.repo(e, undo) };
    try {
      return await work(manager);
    } catch (error) {
      for (const fn of undo.reverse()) fn();
      throw error;
    }
  }

  async withLockedUser<T>(
    id: number,
    work: (user: Usuario, manager: unknown) => Promise<T>,
  ): Promise<T> {
    const previous = this.locks.get(id) ?? Promise.resolve();
    let release!: () => void;
    const mine = new Promise<void>((r) => (release = r));
    this.locks.set(
      id,
      previous.then(() => mine),
    );
    await previous;
    try {
      return await this.transaction(async (manager) => {
        // Pausa para que la petición concurrente quede realmente en espera.
        await new Promise((r) => setImmediate(r));
        const user = this.usuarios.find((u) => u.id === id);
        if (!user) throw Object.assign(new Error('nf'), { status: 404 });
        return work({ ...user } as unknown as Usuario, manager);
      });
    } finally {
      release();
    }
  }
}

function lockedUsers(db: Db): UsuariosService {
  return {
    withLockedUser: <T>(
      id: number,
      work: (user: Usuario, manager: unknown) => Promise<T>,
    ) => db.withLockedUser(id, work),
    // Igual que UsuariosService.updatePassword: hash + authz_version + 1 (mismo manager).
    updatePassword: async (
      id: number,
      hash: string,
      manager: { getRepository: (e: unknown) => ReturnType<Db['repo']> },
    ) => {
      if (db.failPasswordUpdate)
        throw new Error('fallo al escribir la contraseña');
      const repo = manager.getRepository(Usuario);
      const u = await repo.findOne({ where: { id } });
      await repo.update(
        { id },
        { password: hash, authz_version: (u!.authz_version as number) + 1 },
      );
    },
  } as unknown as UsuariosService;
}

class TestService extends EmailVerificationService {
  clock = new Date('2026-12-06T12:00:00.000Z');
  protected now(): Date {
    return new Date(this.clock.getTime());
  }
  advance(ms: number) {
    this.clock = new Date(this.clock.getTime() + ms);
  }
}

const FRONTEND = 'http://127.0.0.1:8100';
const PASSWORD = 'clave-efimera-' + Math.random().toString(36).slice(2);
const MIN = 60 * 1000;

function setup(config: Record<string, unknown> = { FRONTEND_URL: FRONTEND }) {
  const db = new Db();
  const sent: Array<{ to: string; nombre: string; url: string }> = [];
  const notifications = {
    sendEmailVerification: jest.fn(
      (to: string, nombre: string, url: string) => {
        sent.push({ to, nombre, url });
        return Promise.resolve();
      },
    ),
  };
  const usuarioRepository = {
    ...db.repo(Usuario, null),
    manager: {
      transaction: (w: (m: unknown) => Promise<unknown>) => db.transaction(w),
    },
  };
  const service = new TestService(
    usuarioRepository as never,
    db.repo(EmailVerificationToken, null) as never,
    lockedUsers(db),
    notifications as unknown as NotificationsService,
    new ConfigService(config),
  );
  const tokenOf = (i = sent.length - 1) =>
    new URL(sent[i].url).hash.replace(/^#token=/, '');
  const register = (email = 'ana@example.test') =>
    service.register({
      email,
      password: PASSWORD,
      nombre: 'Ana',
      apellido: 'Prueba',
    });
  return { db, sent, notifications, service, tokenOf, register };
}

describe('EmailVerificationService.register', () => {
  it('creates persona + pending user + one hashed token and mails a fragment URL', async () => {
    const { db, sent, tokenOf, register, service } = setup();
    await register('  Ana@Example.TEST ');

    expect(db.personas).toHaveLength(1);
    expect(db.usuarios).toHaveLength(1);
    const user = db.usuarios[0];
    expect(user).toMatchObject({
      email: 'ana@example.test',
      email_normalized: 'ana@example.test',
      account_status: 'pending_email',
      activo: false,
      email_verified_at: null,
      rol_id: null,
      email_version: 1,
      authz_version: 1,
      es_temporal: false,
    });
    expect(user.password).not.toBe(PASSWORD);
    expect(await bcrypt.compare(PASSWORD, user.password as string)).toBe(true);

    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe('ana@example.test');
    expect(sent[0].url.startsWith(`${FRONTEND}/verificar-correo#token=`)).toBe(
      true,
    );
    const token = tokenOf();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);

    expect(db.tokens).toHaveLength(1);
    const t = db.tokens[0];
    expect(
      (t.token_hash as Buffer).equals(digestVerificationToken(token)),
    ).toBe(true);
    expect(t).toMatchObject({
      user_id: user.id,
      purpose: 'email_verification',
      email_normalized: 'ana@example.test',
      email_version: 1,
      active_slot: 1,
      consumed_at: null,
      revoked_at: null,
    });
    expect(
      (t.expires_at as Date).getTime() - (t.created_at as Date).getTime(),
    ).toBe(30 * MIN);
    expect((t.created_at as Date).getTime()).toBe(service.clock.getTime());
    // El token en claro no se persiste en ninguna tabla.
    expect(JSON.stringify([db.personas, db.usuarios, db.tokens])).not.toContain(
      token,
    );
  });

  it('a duplicate address changes nothing and sends nothing (uniform outcome)', async () => {
    const { db, sent, register } = setup();
    await register();
    const before = JSON.stringify(db.usuarios);
    await expect(
      setupReuse(db).service.register({
        email: 'ANA@example.test',
        password: 'otra-clave-distinta',
        nombre: 'Intrusa',
        apellido: 'X',
      }),
    ).resolves.toBeUndefined();
    expect(JSON.stringify(db.usuarios)).toBe(before);
    expect(db.personas).toHaveLength(1);
    expect(db.tokens).toHaveLength(1);
    expect(sent).toHaveLength(1);
  });

  it('a concurrent duplicate insert resolves uniformly and rolls back the persona', async () => {
    const { db, sent, register } = setup();
    db.failNextUserInsert = true;
    await expect(register()).resolves.toBeUndefined();
    expect(db.personas).toHaveLength(0);
    expect(db.usuarios).toHaveLength(0);
    expect(db.tokens).toHaveLength(0);
    expect(sent).toHaveLength(0);
  });

  it('a transport failure revokes only that token and does not fail the request', async () => {
    const { db, notifications, register } = setup();
    notifications.sendEmailVerification.mockRejectedValueOnce(
      new Error('smtp'),
    );
    await expect(register()).resolves.toBeUndefined();
    expect(db.usuarios[0].account_status).toBe('pending_email');
    expect(db.tokens[0]).toMatchObject({
      active_slot: null,
      consumed_at: null,
    });
    expect(db.tokens[0].revoked_at).toBeInstanceOf(Date);
  });

  it('a missing or unsafe FRONTEND_URL never sends and revokes the token', async () => {
    for (const FRONTEND_URL of [
      undefined,
      'javascript:alert(1)',
      'http://x/?a=1',
    ]) {
      const { db, notifications, register } = setup({ FRONTEND_URL });
      await register();
      expect(notifications.sendEmailVerification).not.toHaveBeenCalled();
      expect(db.tokens[0].active_slot).toBeNull();
    }
  });

  it('propagates infrastructure errors other than duplicates', async () => {
    const { db, register } = setup();
    jest.spyOn(db, 'transaction').mockRejectedValueOnce(new Error('db down'));
    await expect(register()).rejects.toThrow('db down');
  });
});

/** Segundo servicio sobre la misma base (otro proceso/petición). */
function setupReuse(db: Db) {
  const usuarioRepository = {
    ...db.repo(Usuario, null),
    manager: {
      transaction: (w: (m: unknown) => Promise<unknown>) => db.transaction(w),
    },
  };
  const service = new TestService(
    usuarioRepository as never,
    db.repo(EmailVerificationToken, null) as never,
    lockedUsers(db),
    { sendEmailVerification: jest.fn() } as unknown as NotificationsService,
    new ConfigService({ FRONTEND_URL: FRONTEND }),
  );
  return { service };
}

describe('EmailVerificationService.confirm', () => {
  const invalid = { response: { message: VERIFICATION_INVALID_MESSAGE } };

  it('activates the account, consumes the token and never touches roles', async () => {
    const { db, service, tokenOf, register } = setup();
    await register();
    service.advance(5 * MIN);
    await service.confirm(tokenOf());
    expect(db.usuarios[0]).toMatchObject({
      account_status: 'active',
      activo: true,
      rol_id: null,
      authz_version: 1,
    });
    expect((db.usuarios[0].email_verified_at as Date).getTime()).toBe(
      service.clock.getTime(),
    );
    expect(db.tokens[0]).toMatchObject({ active_slot: null, revoked_at: null });
    expect(db.tokens[0].consumed_at).toBeInstanceOf(Date);
  });

  it('rejects replay, unknown, empty and expired tokens with the same 400', async () => {
    const { service, tokenOf, register } = setup();
    await register();
    const token = tokenOf();
    await service.confirm(token);
    await expect(service.confirm(token)).rejects.toMatchObject(invalid);
    await expect(service.confirm('desconocido')).rejects.toMatchObject(invalid);
    await expect(service.confirm('')).rejects.toBeInstanceOf(
      BadRequestException,
    );

    const other = setup();
    await other.register();
    other.service.advance(30 * MIN);
    await expect(other.service.confirm(other.tokenOf())).rejects.toMatchObject(
      invalid,
    );
    expect(other.db.usuarios[0].account_status).toBe('pending_email');
  });

  it('never re-enables a suspended or disabled account', async () => {
    for (const status of ['suspended', 'disabled']) {
      const { db, service, tokenOf, register } = setup();
      await register();
      db.usuarios[0].account_status = status;
      await expect(service.confirm(tokenOf())).rejects.toMatchObject(invalid);
      expect(db.usuarios[0].account_status).toBe(status);
      expect(db.tokens[0].consumed_at).toBeNull();
    }
  });

  it('rejects a token bound to an older email version or address', async () => {
    const { db, service, tokenOf, register } = setup();
    await register();
    db.usuarios[0].email_version = 2;
    await expect(service.confirm(tokenOf())).rejects.toMatchObject(invalid);
    db.usuarios[0].email_version = 1;
    db.usuarios[0].email_normalized = 'otra@example.test';
    await expect(service.confirm(tokenOf())).rejects.toMatchObject(invalid);
    expect(db.usuarios[0].account_status).toBe('pending_email');
  });

  it('two concurrent confirmations: exactly one succeeds', async () => {
    const { db, service, tokenOf, register } = setup();
    await register();
    const token = tokenOf();
    const results = await Promise.allSettled([
      service.confirm(token),
      service.confirm(token),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find((r) => r.status === 'rejected');
    expect(rejected?.reason).toBeInstanceOf(BadRequestException);
    expect(db.usuarios[0].account_status).toBe('active');
  });

  it('rolls back the token consumption if activation fails', async () => {
    const { db, service, tokenOf, register } = setup();
    await register();
    const token = tokenOf();
    db.failUserUpdate = true;
    await expect(service.confirm(token)).rejects.toMatchObject(invalid);
    expect(db.tokens[0]).toMatchObject({ consumed_at: null, active_slot: 1 });
    expect(db.usuarios[0].account_status).toBe('pending_email');
  });
});

describe('EmailVerificationService.activate (V1-2a)', () => {
  const invalid = { response: { message: VERIFICATION_INVALID_MESSAGE } };
  const NEW_PASSWORD = 'nueva-clave-' + Math.random().toString(36).slice(2);

  it('verifies the email, sets the chosen password and bumps authz_version in one commit', async () => {
    const { db, service, tokenOf, register } = setup();
    await register();
    const oldHash = db.usuarios[0].password as string;
    await service.activate(tokenOf(), NEW_PASSWORD);
    const u = db.usuarios[0];
    expect(u).toMatchObject({
      account_status: 'active',
      activo: true,
      rol_id: null,
    });
    expect(u.email_verified_at).toBeInstanceOf(Date);
    expect(u.authz_version).toBe(2);
    expect(u.password).not.toBe(oldHash);
    expect(await bcrypt.compare(NEW_PASSWORD, u.password as string)).toBe(true);
    expect(db.tokens[0].consumed_at).toBeInstanceOf(Date);
  });

  it('rejects a short password before touching the token', async () => {
    const { db, service, tokenOf, register } = setup();
    await register();
    await expect(service.activate(tokenOf(), 'corta')).rejects.toMatchObject(
      invalid,
    );
    expect(db.tokens[0].consumed_at).toBeNull();
    expect(db.usuarios[0].account_status).toBe('pending_email');
  });

  it('cannot be replayed nor used on an already active account (no password takeover)', async () => {
    const { db, service, tokenOf, register } = setup();
    await register();
    const token = tokenOf();
    await service.activate(token, NEW_PASSWORD);
    const hash = db.usuarios[0].password;
    await expect(
      service.activate(token, 'otra-clave-123'),
    ).rejects.toMatchObject(invalid);
    expect(db.usuarios[0].password).toBe(hash);

    const other = setup();
    await other.register();
    other.db.usuarios[0].account_status = 'active';
    other.db.usuarios[0].email_verified_at = new Date();
    const before = other.db.usuarios[0].password;
    await expect(
      other.service.activate(other.tokenOf(), NEW_PASSWORD),
    ).rejects.toMatchObject(invalid);
    expect(other.db.usuarios[0].password).toBe(before);
  });

  it('rolls back the activation if writing the password fails', async () => {
    const { db, service, tokenOf, register } = setup();
    await register();
    db.failPasswordUpdate = true;
    await expect(service.activate(tokenOf(), NEW_PASSWORD)).rejects.toThrow(
      'contraseña',
    );
    expect(db.usuarios[0].account_status).toBe('pending_email');
    expect(db.usuarios[0].email_verified_at).toBeNull();
    expect(db.tokens[0]).toMatchObject({ consumed_at: null, active_slot: 1 });
  });

  it('two concurrent activations: exactly one succeeds', async () => {
    const { service, tokenOf, register } = setup();
    await register();
    const token = tokenOf();
    const results = await Promise.allSettled([
      service.activate(token, NEW_PASSWORD),
      service.activate(token, 'otra-clave-456'),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  });
});

describe('EmailVerificationService.resend', () => {
  it('respects the 60 s cooldown, then rotates the token', async () => {
    const { db, sent, service, tokenOf, register } = setup();
    await register();
    const first = tokenOf();

    service.advance(30 * 1000);
    await service.resend('ana@example.test');
    expect(sent).toHaveLength(1);
    expect(db.tokens).toHaveLength(1);

    service.advance(31 * 1000);
    await service.resend(' ANA@example.test');
    expect(sent).toHaveLength(2);
    const second = tokenOf();
    expect(second).not.toBe(first);
    expect(db.tokens[0].active_slot).toBeNull();
    expect(db.tokens[0].revoked_at).toBeInstanceOf(Date);
    expect(db.tokens[1].active_slot).toBe(1);

    await expect(service.confirm(first)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await service.confirm(second);
    expect(db.usuarios[0].account_status).toBe('active');
  });

  it('caps at 5 tokens per hour per account, then allows again after the window', async () => {
    const { db, sent, service, register } = setup();
    await register();
    for (let i = 0; i < 6; i++) {
      service.advance(2 * MIN);
      await service.resend('ana@example.test');
    }
    expect(db.tokens).toHaveLength(5);
    expect(sent).toHaveLength(5);
    service.advance(60 * MIN);
    await service.resend('ana@example.test');
    expect(db.tokens).toHaveLength(6);
  });

  it('is a silent no-op for unknown, active, suspended or malformed addresses', async () => {
    const { db, sent, service, tokenOf, register } = setup();
    await register();
    await service.confirm(tokenOf());
    service.advance(5 * MIN);
    for (const email of [
      'ana@example.test',
      'nadie@example.test',
      'no-es-correo',
      '',
    ]) {
      await expect(service.resend(email)).resolves.toBeUndefined();
    }
    db.usuarios[0].account_status = 'suspended';
    await service.resend('ana@example.test');
    expect(sent).toHaveLength(1);
    expect(db.tokens).toHaveLength(1);
  });
});

describe('helpers', () => {
  it('builds the URL only from a configured http(s) origin and keeps the token in the fragment', () => {
    expect(buildVerificationUrl('https://app.example.test/', 'tok')).toBe(
      'https://app.example.test/verificar-correo#token=tok',
    );
    expect(buildVerificationUrl('http://127.0.0.1:8100/panel', 'tok')).toBe(
      'http://127.0.0.1:8100/panel/verificar-correo#token=tok',
    );
    for (const bad of [
      undefined,
      '',
      'ftp://x.test',
      'javascript:alert(1)',
      'https://u:p@x.test',
      'https://x.test/#a',
      'no es url',
    ])
      expect(buildVerificationUrl(bad, 'tok')).toBeNull();
  });

  it('bounds the configurable TTL to [5, 1440] minutes with a 30 min default', () => {
    expect(resolveVerificationTtlMs(undefined)).toBe(30 * MIN);
    expect(resolveVerificationTtlMs('abc')).toBe(30 * MIN);
    expect(resolveVerificationTtlMs('1')).toBe(5 * MIN);
    expect(resolveVerificationTtlMs('45')).toBe(45 * MIN);
    expect(resolveVerificationTtlMs(99999)).toBe(1440 * MIN);
  });

  it('escapes user-supplied names in the verification email', async () => {
    const provider = { sendEmail: jest.fn() };
    const svc = new NotificationsService(
      new ConfigService({}),
      provider as never,
    );
    await svc.sendEmailVerification(
      'a@example.test',
      '<script>x</script>',
      'http://127.0.0.1:8100/verificar-correo#token=a"b',
      new Date('2026-12-06T12:30:00Z'),
    );
    const [[, , html, text]] = provider.sendEmail.mock.calls as Array<
      [string, string, string, string]
    >;
    expect(text).toContain('<script>x</script>'); // texto plano: sin HTML que escapar
    expect(html).not.toContain('<script>');
    expect(html).toContain(escapeHtml('<script>x</script>'));
    // La URL se normaliza: la comilla llega codificada y nunca cierra el atributo.
    expect(html).toContain('token=a%22b');
    expect(html).not.toContain('token=a"b');
  });
});

describe('HTTP contract of the public registration routes', () => {
  const pipe = new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  const validate = <T>(metatype: new () => T, value: object) =>
    pipe.transform(value, { type: 'body', metatype });
  const valid = {
    email: 'Ana@Example.test',
    password: PASSWORD,
    password_confirmation: PASSWORD,
    nombre: 'Ana',
    apellido: 'Prueba',
  };
  const guard = new RejectPrivilegeFieldsGuard();
  const ctx = (body: unknown) =>
    ({
      switchToHttp: () => ({ getRequest: () => ({ body }) }),
    }) as unknown as ExecutionContext;

  const handler = (name: keyof AuthController): object =>
    Object.getOwnPropertyDescriptor(AuthController.prototype, name)
      ?.value as object;

  it('register is public (no JWT/menu guard), 202, with the privilege guard', () => {
    const h = handler('register');
    // El guard de habilitación corre primero: cerrado = 404 antes de mirar el body.
    expect(Reflect.getMetadata(GUARDS_METADATA, h)).toEqual([
      PublicRegistrationGuard,
      RejectPrivilegeFieldsGuard,
    ]);
    expect(
      Reflect.getMetadata(GUARDS_METADATA, handler('resendVerification')),
    ).toEqual([PublicRegistrationGuard]);
    // confirm es parte del registro público: cerrado junto con él.
    expect(
      Reflect.getMetadata(GUARDS_METADATA, handler('confirmEmail')),
    ).toEqual([PublicRegistrationGuard]);
    // La activación de cuentas administrativas NO depende del registro público.
    expect(
      Reflect.getMetadata(GUARDS_METADATA, handler('activateAccount')),
    ).toBeUndefined();
    expect(
      Reflect.getMetadata(HTTP_CODE_METADATA, handler('activateAccount')),
    ).toBe(HttpStatus.OK);
    expect(Reflect.getMetadata(GUARDS_METADATA, h)).not.toContain(JwtAuthGuard);
    expect(Reflect.getMetadata(HTTP_CODE_METADATA, h)).toBe(
      HttpStatus.ACCEPTED,
    );
    expect(
      Reflect.getMetadata(HTTP_CODE_METADATA, handler('resendVerification')),
    ).toBe(HttpStatus.ACCEPTED);
    expect(
      Reflect.getMetadata(HTTP_CODE_METADATA, handler('confirmEmail')),
    ).toBe(HttpStatus.OK);
  });

  it('public registration is closed unless explicitly enabled', () => {
    const closed = [undefined, '', 'false', '1', 'yes', 'TRUE ish'];
    for (const value of closed) {
      const g = new PublicRegistrationGuard(
        new ConfigService({ [PUBLIC_REGISTRATION_FLAG]: value }),
      );
      expect(() => g.canActivate()).toThrow(NotFoundException);
      expect(isPublicRegistrationEnabled(value)).toBe(false);
    }
    const open = new PublicRegistrationGuard(
      new ConfigService({ [PUBLIC_REGISTRATION_FLAG]: ' True ' }),
    );
    expect(open.canActivate()).toBe(true);
  });

  it.each(PRIVILEGE_FIELDS.map((f) => [f]))(
    'rejects privilege field %s with 422',
    (field) => {
      expect(() => guard.canActivate(ctx({ ...valid, [field]: 1 }))).toThrow(
        UnprocessableEntityException,
      );
    },
  );

  it('privilege detection is case-insensitive and ordinary bodies pass', () => {
    expect(() => guard.canActivate(ctx({ ...valid, Rol_Id: 1 }))).toThrow(
      UnprocessableEntityException,
    );
    expect(guard.canActivate(ctx(valid))).toBe(true);
    expect(guard.canActivate(ctx(undefined))).toBe(true);
  });

  it('normalizes the address and trims names', async () => {
    await expect(
      validate(RegisterDto, { ...valid, nombre: '  Ana  ' }),
    ).resolves.toEqual({ ...valid, email: 'ana@example.test', nombre: 'Ana' });
  });

  it.each([
    ['mismatched confirmation', { password_confirmation: 'otra-cosa-123' }],
    ['short password', { password: 'corta', password_confirmation: 'corta' }],
    ['blank name', { nombre: '   ' }],
    ['long surname', { apellido: 'x'.repeat(101) }],
    ['bad email', { email: 'no-es-correo' }],
    ['undeclared field', { telefono: '123' }],
  ])('rejects %s with 400', async (_label, patch) => {
    await expect(
      validate(RegisterDto, { ...valid, ...patch }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('resend and confirm accept only their single field', async () => {
    await expect(
      validate(ResendVerificationDto, { email: 'a@example.test', x: 1 }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      validate(ConfirmEmailDto, { token: 'x'.repeat(129) }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(validate(ConfirmEmailDto, { token: 'abc' })).resolves.toEqual({
      token: 'abc',
    });
  });
});
