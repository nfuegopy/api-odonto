import {
  BadRequestException,
  Logger,
  UnauthorizedException,
  NotFoundException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'crypto';
import { FindOperator } from 'typeorm';
import {
  AuthService,
  digestOpaqueToken,
  isAccountEnabled,
  OPAQUE_TOKEN_BYTES,
} from './auth.service';
import {
  PASSWORD_RESET_TOKEN_DIGEST_PREFIX,
  PasswordResetToken,
} from './entities/password-reset-token.entity';
import {
  REFRESH_TOKEN_DIGEST_PREFIX,
  RefreshToken,
} from './entities/refresh-token.entity';
import { UsuariosService } from '../gestion/usuarios/usuarios.service';
import { NotificationsService } from '../common/notifications/notifications.service';

const ephemeralPassword = randomBytes(18).toString('base64url');
let passwordHash: string;

beforeAll(async () => {
  passwordHash = await bcrypt.hash(ephemeralPassword, 4);
});

type State = {
  account_status: 'pending_email' | 'active' | 'suspended' | 'disabled';
  email_verified_at: Date | null;
};

const DISABLED_STATES: Array<[string, State]> = [
  [
    'pending_email',
    { account_status: 'pending_email', email_verified_at: null },
  ],
  [
    'active sin verificar',
    { account_status: 'active', email_verified_at: null },
  ],
  [
    'suspended',
    {
      account_status: 'suspended',
      email_verified_at: new Date('2026-01-01T00:00:00Z'),
    },
  ],
  [
    'disabled',
    {
      account_status: 'disabled',
      email_verified_at: new Date('2026-01-01T00:00:00Z'),
    },
  ],
];

const ENABLED: State = {
  account_status: 'active',
  email_verified_at: new Date('2026-01-01T00:00:00Z'),
};

function makeUser(state: State, overrides: Record<string, unknown> = {}) {
  return {
    id: 7,
    email: 'admin@example.test',
    email_normalized: 'admin@example.test',
    password: passwordHash,
    persona_id: 3,
    rol_id: null,
    rol: null,
    persona: { id: 3, nombre: 'Ada', apellido: 'Prueba' },
    activo: state.account_status === 'active',
    es_temporal: false,
    email_version: 1,
    authz_version: 4,
    fecha_creacion: new Date('2026-01-01T00:00:00Z'),
    ...state,
    ...overrides,
  };
}

const sha = (prefix: string, token: string) =>
  createHash('sha256')
    .update(prefix + token, 'utf8')
    .digest();

describe('AuthService (OD-006-L2-C3)', () => {
  let service: AuthService;
  let usuarios: {
    findByEmail: jest.Mock;
    findOne: jest.Mock;
    updatePassword: jest.Mock;
    withLockedUser: jest.Mock;
  };
  let jwt: { sign: jest.Mock };
  let notifications: { sendResetPasswordEmail: jest.Mock };
  let refreshRepo: { save: jest.Mock; findOne: jest.Mock; update: jest.Mock };
  let resetRepo: {
    save: jest.Mock;
    findOne: jest.Mock;
    update: jest.Mock;
    delete: jest.Mock;
  };

  /** Ninguna llamada a repositorios contiene el token plaintext. */
  const expectNoPlaintextInRepos = (token: string) => {
    const calls = [
      ...refreshRepo.save.mock.calls,
      ...refreshRepo.findOne.mock.calls,
      ...refreshRepo.update.mock.calls,
      ...resetRepo.save.mock.calls,
      ...resetRepo.findOne.mock.calls,
      ...resetRepo.update.mock.calls,
      ...resetRepo.delete.mock.calls,
    ];
    const serialized = JSON.stringify(calls, (_k, v: unknown) =>
      v instanceof FindOperator ? String(v.value) : v,
    );
    expect(serialized).not.toContain(token);
    for (const call of calls) {
      for (const arg of call as unknown[]) {
        if (arg && typeof arg === 'object') {
          expect(Object.keys(arg)).not.toContain('token');
        }
      }
    }
  };

  beforeEach(async () => {
    usuarios = {
      findByEmail: jest.fn(),
      findOne: jest.fn(),
      updatePassword: jest.fn(),
      withLockedUser: jest.fn(),
    };
    jwt = { sign: jest.fn().mockReturnValue('signed.jwt') };
    notifications = {
      sendResetPasswordEmail: jest.fn().mockResolvedValue(undefined),
    };
    refreshRepo = {
      save: jest.fn().mockResolvedValue(undefined),
      findOne: jest.fn(),
      update: jest.fn(),
    };
    resetRepo = {
      save: jest.fn().mockResolvedValue(undefined),
      findOne: jest.fn(),
      update: jest.fn(),
      delete: jest.fn().mockResolvedValue({ affected: 0 }),
    };

    usuarios.withLockedUser.mockImplementation(async (id, work) => {
      const current = (await usuarios.findOne(id)) ?? makeUser(ENABLED);
      const manager = {
        getRepository: (entity: unknown) =>
          entity === RefreshToken
            ? refreshRepo
            : entity === PasswordResetToken
              ? resetRepo
              : { findOneOrFail: jest.fn().mockResolvedValue(current) },
      };
      return work(current, manager);
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsuariosService, useValue: usuarios },
        { provide: JwtService, useValue: jwt },
        { provide: NotificationsService, useValue: notifications },
        {
          provide: getRepositoryToken(PasswordResetToken),
          useValue: resetRepo,
        },
        { provide: getRepositoryToken(RefreshToken), useValue: refreshRepo },
      ],
    }).compile();

    service = module.get(AuthService);
  });

  describe('contrato de digest', () => {
    it('SHA-256 de prefijo+token, Buffer(32), propósitos separados', () => {
      const token = randomBytes(OPAQUE_TOKEN_BYTES).toString('base64url');
      const r = digestOpaqueToken(REFRESH_TOKEN_DIGEST_PREFIX, token);
      const p = digestOpaqueToken(PASSWORD_RESET_TOKEN_DIGEST_PREFIX, token);
      expect(REFRESH_TOKEN_DIGEST_PREFIX).toBe('odonto:refresh:');
      expect(PASSWORD_RESET_TOKEN_DIGEST_PREFIX).toBe('odonto:reset:');
      expect(Buffer.isBuffer(r)).toBe(true);
      expect(r).toHaveLength(32);
      expect(r.equals(sha('odonto:refresh:', token))).toBe(true);
      expect(p.equals(sha('odonto:reset:', token))).toBe(true);
      expect(r.equals(p)).toBe(false);
    });

    it('isAccountEnabled exige active + verificado', () => {
      expect(isAccountEnabled(ENABLED)).toBe(true);
      for (const [, s] of DISABLED_STATES)
        expect(isAccountEnabled(s)).toBe(false);
      expect(isAccountEnabled(null)).toBe(false);
      expect(isAccountEnabled({ account_status: 'active' })).toBe(false);
    });
  });

  describe('validateUser', () => {
    it.each(DISABLED_STATES)(
      '%s con contraseña correcta → null',
      async (_n, state) => {
        usuarios.findByEmail.mockResolvedValue(makeUser(state));
        await expect(
          service.validateUser('admin@example.test', ephemeralPassword),
        ).resolves.toBeNull();
      },
    );

    it('cuenta habilitada → usuario sin password', async () => {
      usuarios.findByEmail.mockResolvedValue(makeUser(ENABLED));
      const result = await service.validateUser(
        'admin@example.test',
        ephemeralPassword,
      );
      expect(result).not.toBeNull();
      expect(result).not.toHaveProperty('password');
    });

    it('contraseña incorrecta o usuario inexistente → null', async () => {
      usuarios.findByEmail.mockResolvedValue(makeUser(ENABLED));
      await expect(
        service.validateUser('admin@example.test', 'otra-clave-x'),
      ).resolves.toBeNull();
      usuarios.findByEmail.mockResolvedValue(undefined);
      await expect(
        service.validateUser('nadie@example.test', ephemeralPassword),
      ).resolves.toBeNull();
    });
  });

  describe('login', () => {
    it.each(DISABLED_STATES)(
      '%s → rechazo sin firma ni persistencia refresh',
      async (_n, state) => {
        const { password: _p, ...user } = makeUser(state);
        await expect(service.login(user as never)).rejects.toBeInstanceOf(
          UnauthorizedException,
        );
        expect(jwt.sign).not.toHaveBeenCalled();
        expect(refreshRepo.save).not.toHaveBeenCalled();
      },
    );

    it('cuenta habilitada → firma con authz_version y persiste solo digest', async () => {
      const { password: _p, ...user } = makeUser(ENABLED);
      const result = await service.login(user as never);

      expect(jwt.sign).toHaveBeenCalledWith(
        expect.objectContaining({ sub: 7, authz_version: 4 }),
      );
      expect(result.access_token).toBe('signed.jwt');
      expect(result.refresh_token).toMatch(/^[A-Za-z0-9_-]{43}$/);

      expect(refreshRepo.save).toHaveBeenCalledTimes(1);
      const saved = refreshRepo.save.mock.calls[0][0];
      expect(saved.usuario_id).toBe(7);
      expect(Buffer.isBuffer(saved.token_hash)).toBe(true);
      expect(
        saved.token_hash.equals(sha('odonto:refresh:', result.refresh_token)),
      ).toBe(true);
      expect(saved.expira_en.getTime()).toBeGreaterThan(Date.now());
      expectNoPlaintextInRepos(result.refresh_token);
    });
  });

  describe('refresh', () => {
    const token = randomBytes(32).toString('base64url');
    const registro = { id: 11, usuario_id: 7, revocado: false };

    it('busca y consume por digest con vigencia; affected=1 emite', async () => {
      refreshRepo.findOne.mockResolvedValue(registro);
      refreshRepo.update.mockResolvedValue({ affected: 1 });
      usuarios.findOne.mockResolvedValue(makeUser(ENABLED));

      const result = await service.refresh(token);

      const where = refreshRepo.findOne.mock.calls[0][0].where;
      expect(where.token_hash.equals(sha('odonto:refresh:', token))).toBe(true);
      expect(where.revocado).toBe(false);
      expect(where.expira_en).toBeInstanceOf(FindOperator);
      expect(where.expira_en.type).toBe('moreThan');

      const [criteria, values] = refreshRepo.update.mock.calls[0];
      expect(criteria).toMatchObject({ id: 11, revocado: false });
      expect(criteria.token_hash.equals(sha('odonto:refresh:', token))).toBe(
        true,
      );
      expect(criteria.expira_en.type).toBe('moreThan');
      expect(values).toEqual({ revocado: true });

      expect(jwt.sign).toHaveBeenCalledWith(
        expect.objectContaining({ authz_version: 4 }),
      );
      expect(result.refresh_token).not.toBe(token);
      expectNoPlaintextInRepos(token);
      expectNoPlaintextInRepos(result.refresh_token);
    });

    it('affected=0 (perdedor de carrera) → rechazo sin emitir', async () => {
      refreshRepo.findOne.mockResolvedValue(registro);
      refreshRepo.update.mockResolvedValue({ affected: 0 });
      await expect(service.refresh(token)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(jwt.sign).not.toHaveBeenCalled();
      expect(refreshRepo.save).not.toHaveBeenCalled();
    });

    it('token desconocido/expirado/revocado → rechazo sin UPDATE', async () => {
      refreshRepo.findOne.mockResolvedValue(null);
      await expect(service.refresh(token)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(refreshRepo.update).not.toHaveBeenCalled();
      expect(jwt.sign).not.toHaveBeenCalled();
    });

    it.each(DISABLED_STATES)(
      'usuario %s → token consumido, sin firma ni nuevo refresh',
      async (_n, state) => {
        refreshRepo.findOne.mockResolvedValue(registro);
        refreshRepo.update.mockResolvedValue({ affected: 1 });
        usuarios.findOne.mockResolvedValue(makeUser(state));
        await expect(service.refresh(token)).rejects.toBeInstanceOf(
          UnauthorizedException,
        );
        expect(jwt.sign).not.toHaveBeenCalled();
        expect(refreshRepo.save).not.toHaveBeenCalled();
      },
    );

    it('usuario inexistente → rechazo genérico', async () => {
      refreshRepo.findOne.mockResolvedValue(registro);
      refreshRepo.update.mockResolvedValue({ affected: 1 });
      usuarios.findOne.mockRejectedValue(
        new NotFoundException('no encontrado'),
      );
      await expect(service.refresh(token)).rejects.toThrow(
        'Refresh token inválido o expirado.',
      );
    });
  });

  it('logout revoca por digest sin plaintext', async () => {
    const token = randomBytes(32).toString('base64url');
    refreshRepo.update.mockResolvedValue({ affected: 1 });
    await service.logout(token);
    const [criteria, values] = refreshRepo.update.mock.calls[0];
    expect(criteria.token_hash.equals(sha('odonto:refresh:', token))).toBe(
      true,
    );
    expect(criteria.revocado).toBe(false);
    expect(values).toEqual({ revocado: true });
    expectNoPlaintextInRepos(token);
  });

  describe('forgotPassword', () => {
    it.each(DISABLED_STATES)('%s → sin token ni correo', async (_n, state) => {
      usuarios.findByEmail.mockResolvedValue(makeUser(state));
      await service.forgotPassword('admin@example.test');
      expect(resetRepo.save).not.toHaveBeenCalled();
      expect(notifications.sendResetPasswordEmail).not.toHaveBeenCalled();
    });

    it('habilitada → persiste digest reset, envía plaintext solo por correo (mock)', async () => {
      usuarios.findByEmail.mockResolvedValue(makeUser(ENABLED));
      await service.forgotPassword('admin@example.test');

      const sent = notifications.sendResetPasswordEmail.mock
        .calls[0][2] as string;
      const saved = resetRepo.save.mock.calls[0][0];
      expect(saved.token_hash.equals(sha('odonto:reset:', sent))).toBe(true);
      expect(saved.token_hash.equals(sha('odonto:refresh:', sent))).toBe(false);
      expectNoPlaintextInRepos(sent);
    });

    it('fallo de envío no registra token ni correo', async () => {
      const errorSpy = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);
      usuarios.findByEmail.mockResolvedValue(makeUser(ENABLED));
      notifications.sendResetPasswordEmail.mockRejectedValue(
        new Error('smtp caído'),
      );
      await service.forgotPassword('admin@example.test');
      await new Promise((r) => setImmediate(r));

      const sent = notifications.sendResetPasswordEmail.mock
        .calls[0][2] as string;
      const logged = JSON.stringify(errorSpy.mock.calls);
      expect(errorSpy).toHaveBeenCalled();
      expect(logged).not.toContain(sent);
      expect(logged).not.toContain('admin@example.test');
      errorSpy.mockRestore();
    });
  });

  describe('resetPassword', () => {
    const token = randomBytes(32).toString('base64url');
    const nueva = randomBytes(12).toString('base64url');

    it('affected=1 y cuenta habilitada → actualiza con hash bcrypt', async () => {
      resetRepo.findOne.mockResolvedValue({
        id: 5,
        usuario_id: 7,
        usado: false,
      });
      resetRepo.update.mockResolvedValue({ affected: 1 });
      usuarios.findOne.mockResolvedValue(makeUser(ENABLED));

      await service.resetPassword(token, nueva);

      const [criteria, values] = resetRepo.update.mock.calls[0];
      expect(criteria.token_hash.equals(sha('odonto:reset:', token))).toBe(
        true,
      );
      expect(criteria).toMatchObject({ id: 5, usado: false });
      expect(values).toEqual({ usado: true });
      const [id, hash, manager] = usuarios.updatePassword.mock.calls[0];
      expect(manager.getRepository(PasswordResetToken)).toBe(resetRepo);
      expect(id).toBe(7);
      expect(hash).not.toBe(nueva);
      await expect(bcrypt.compare(nueva, hash)).resolves.toBe(true);
      expectNoPlaintextInRepos(token);
    });

    it('affected=0 → rechazo sin cambiar contraseña', async () => {
      resetRepo.findOne.mockResolvedValue({
        id: 5,
        usuario_id: 7,
        usado: false,
      });
      resetRepo.update.mockResolvedValue({ affected: 0 });
      await expect(service.resetPassword(token, nueva)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(usuarios.updatePassword).not.toHaveBeenCalled();
    });

    it('token desconocido → rechazo sin UPDATE', async () => {
      resetRepo.findOne.mockResolvedValue(null);
      await expect(service.resetPassword(token, nueva)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(resetRepo.update).not.toHaveBeenCalled();
    });

    it.each(DISABLED_STATES)(
      'usuario %s → rechazo sin cambiar contraseña',
      async (_n, state) => {
        resetRepo.findOne.mockResolvedValue({
          id: 5,
          usuario_id: 7,
          usado: false,
        });
        resetRepo.update.mockResolvedValue({ affected: 1 });
        usuarios.findOne.mockResolvedValue(makeUser(state));
        await expect(
          service.resetPassword(token, nueva),
        ).rejects.toBeInstanceOf(BadRequestException);
        expect(usuarios.updatePassword).not.toHaveBeenCalled();
      },
    );
  });
  it('login rejects a credential validation snapshot from an older authz_version', async () => {
    const current = makeUser(ENABLED);
    usuarios.findOne.mockResolvedValue({ ...current, authz_version: 5 });
    await expect(service.login(current as never)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(jwt.sign).not.toHaveBeenCalled();
    expect(refreshRepo.save).not.toHaveBeenCalled();
  });

  it('password change validates the password under the user lock and forwards the transaction', async () => {
    usuarios.findOne.mockResolvedValue(makeUser(ENABLED));
    const next = randomBytes(18).toString('hex');
    await service.cambiarPassword(7, ephemeralPassword, next);
    const [id, hash, manager] = usuarios.updatePassword.mock.calls[0];
    expect(id).toBe(7);
    expect(manager.getRepository(RefreshToken)).toBe(refreshRepo);
    expect(await bcrypt.compare(next, hash)).toBe(true);
  });

  it('incorrect current password does not mutate credentials', async () => {
    usuarios.findOne.mockResolvedValue(makeUser(ENABLED));
    await expect(
      service.cambiarPassword(7, 'incorrect', ephemeralPassword),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(usuarios.updatePassword).not.toHaveBeenCalled();
  });
});
