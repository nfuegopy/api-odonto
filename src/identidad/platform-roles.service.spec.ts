import { FindOperator } from 'typeorm';
import { PlatformRolesService } from './platform-roles.service';
import type { UserPlatformRole } from './entities/user-platform-role.entity';

interface Row {
  user_id: number;
  status: 'active' | 'revoked';
  role: { code: string } | null;
}

function serviceWith(rows: Row[] | Error) {
  const find = jest.fn(
    ({ where }: { where: { user_id: number; status: string } }) => {
      if (rows instanceof Error) return Promise.reject(rows);
      expect(where.status).not.toBeInstanceOf(FindOperator);
      return Promise.resolve(
        rows.filter(
          (r) => r.user_id === where.user_id && r.status === where.status,
        ),
      );
    },
  );
  const service = new PlatformRolesService({ find } as unknown as never);
  return { service, find };
}

describe('PlatformRolesService.activeCodes', () => {
  it('returns only ACTIVE assignments of that user, deduplicated and sorted', async () => {
    const { service, find } = serviceWith([
      { user_id: 1, status: 'active', role: { code: 'platform_admin' } },
      { user_id: 1, status: 'active', role: { code: 'platform_admin' } },
      { user_id: 1, status: 'revoked', role: { code: 'platform_support' } },
      { user_id: 2, status: 'active', role: { code: 'platform_admin' } },
    ]);
    await expect(service.activeCodes(1)).resolves.toEqual(['platform_admin']);
    expect(find).toHaveBeenCalledWith({
      where: { user_id: 1, status: 'active' },
      relations: { role: true },
    });
  });

  it('a revoked platform_admin yields no roles', async () => {
    const { service } = serviceWith([
      { user_id: 3, status: 'revoked', role: { code: 'platform_admin' } },
    ]);
    await expect(service.activeCodes(3)).resolves.toEqual([]);
  });

  it('a database without the platform schema yields [] (safe side) instead of failing /auth/me', async () => {
    const { service } = serviceWith(
      Object.assign(new Error('x'), { code: 'ER_NO_SUCH_TABLE' }),
    );
    await expect(service.activeCodes(1)).resolves.toEqual([]);
  });

  it('other database errors propagate', async () => {
    const { service } = serviceWith(new Error('conexión perdida'));
    await expect(service.activeCodes(1)).rejects.toThrow('conexión perdida');
  });

  it('ignores assignments without a loaded role', async () => {
    const { service } = serviceWith([
      { user_id: 1, status: 'active', role: null },
    ] as unknown as UserPlatformRole[] as unknown as Row[]);
    await expect(service.activeCodes(1)).resolves.toEqual([]);
  });
});
