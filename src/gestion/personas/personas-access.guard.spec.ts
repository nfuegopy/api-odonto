import {
  ExecutionContext,
  ForbiddenException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { MenuRolGuard } from '../../common/guards/menu-rol.guard';
import { PlatformAdminGuard } from '../../identidad/guards/platform-admin.guard';
import { PersonasController } from './personas.controller';
import {
  PERSONAS_FORBIDDEN_MESSAGE,
  PersonasAccessGuard,
} from './personas-access.guard';

describe('PersonasAccessGuard', () => {
  const ctx = {} as ExecutionContext;
  const platform = { canActivate: jest.fn() };
  const legacy = { canActivate: jest.fn() };
  const guard = new PersonasAccessGuard(
    platform as unknown as PlatformAdminGuard,
    legacy as unknown as MenuRolGuard,
  );
  const missingTable = Object.assign(new Error('tabla ausente'), {
    driverError: { code: 'ER_NO_SUCH_TABLE' },
  });
  beforeEach(() => jest.resetAllMocks());

  it('protege todo el controlador después del JWT', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, PersonasController)).toEqual([
      JwtAuthGuard,
      PersonasAccessGuard,
    ]);
  });

  it('admite platform_admin sin consultar las tablas heredadas', async () => {
    platform.canActivate.mockResolvedValue(true);
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(legacy.canActivate).not.toHaveBeenCalled();
  });

  it.each([new ForbiddenException(), new ServiceUnavailableException()])(
    'conserva el permiso heredado donde existe (%s)',
    async (error) => {
      platform.canActivate.mockRejectedValue(error);
      legacy.canActivate.mockResolvedValue(true);
      await expect(guard.canActivate(ctx)).resolves.toBe(true);
    },
  );

  it.each([
    [
      'sin permiso',
      new ForbiddenException('Sin permiso para GET en /personas.'),
    ],
    ['sin tablas heredadas', missingTable],
  ])('deniega con un texto claro: %s', async (_label, error) => {
    platform.canActivate.mockRejectedValue(new ForbiddenException());
    legacy.canActivate.mockRejectedValue(error);
    await expect(guard.canActivate(ctx)).rejects.toMatchObject({
      status: 403,
      message: PERSONAS_FORBIDDEN_MESSAGE,
    });
  });

  it('no oculta sesión inválida ni fallas de base', async () => {
    platform.canActivate.mockRejectedValue(new UnauthorizedException());
    await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
    platform.canActivate.mockRejectedValue(new ForbiddenException());
    legacy.canActivate.mockRejectedValue(new Error('conexión'));
    await expect(guard.canActivate(ctx)).rejects.toThrow('conexión');
  });
});
