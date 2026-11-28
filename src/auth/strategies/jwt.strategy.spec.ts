import { UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { randomBytes } from 'crypto';
import { JwtStrategy } from './jwt.strategy';
import type { UsuariosService } from '../../gestion/usuarios/usuarios.service';

const verified = new Date('2026-01-01T00:00:00Z');

function makeUser(overrides: Record<string, unknown> = {}) {
  return {
    id: 7,
    email: 'odontologo@example.test',
    rol: null,
    account_status: 'active',
    email_verified_at: verified,
    authz_version: 3,
    ...overrides,
  };
}

describe('JwtStrategy.validate (OD-006-L2-C3)', () => {
  let findOne: jest.Mock;
  let strategy: JwtStrategy;

  beforeEach(() => {
    findOne = jest.fn();
    const config = {
      getOrThrow: jest.fn().mockReturnValue(randomBytes(32).toString('hex')),
    } as unknown as ConfigService;
    strategy = new JwtStrategy(config, { findOne } as unknown as UsuariosService);
  });

  it('cuenta activa, verificada y authz_version coincidente → request.user mínimo', async () => {
    findOne.mockResolvedValue(makeUser());
    await expect(
      strategy.validate({ sub: 7, email: 'odontologo@example.test', authz_version: 3 }),
    ).resolves.toEqual({ id: 7, email: 'odontologo@example.test', rol: null });
    expect(findOne).toHaveBeenCalledWith(7);
  });

  it.each([
    ['pending_email', { account_status: 'pending_email', email_verified_at: null }],
    ['active sin verificar', { account_status: 'active', email_verified_at: null }],
    ['suspended', { account_status: 'suspended' }],
    ['disabled', { account_status: 'disabled' }],
    ['authz_version distinta', { authz_version: 4 }],
  ])('%s → 401 aunque el JWT sea válido', async (_n, overrides) => {
    findOne.mockResolvedValue(makeUser(overrides));
    await expect(
      strategy.validate({ sub: 7, email: 'odontologo@example.test', authz_version: 3 }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it.each([
    ['sin authz_version (JWT legacy)', { sub: 7, email: 'x@example.test' }],
    ['sub no entero', { sub: '7', authz_version: 3 }],
    ['payload nulo', null],
  ])('%s → 401 sin consultar usuario', async (_n, payload) => {
    await expect(strategy.validate(payload as never)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(findOne).not.toHaveBeenCalled();
  });

  it('usuario inexistente → 401 genérico', async () => {
    findOne.mockRejectedValue(new Error('no encontrado'));
    await expect(
      strategy.validate({ sub: 99, email: 'x@example.test', authz_version: 1 }),
    ).rejects.toThrow('Token inválido.');
  });
});
