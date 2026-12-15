import type { QueryRunner } from 'typeorm';
import { ClinicalCity1800000000020 } from './migrations/1800000000020-ClinicalCity';

describe('migración 20 tras confirmar el ALTER', () => {
  const migration = new ClinicalCity1800000000020();
  it('reanuda sin repetir el DDL', async () => {
    const query = jest.fn().mockResolvedValue([{ ok: 1 }]);
    const q = {
      hasColumn: () => Promise.resolve(true),
      query,
    } as unknown as QueryRunner;
    await migration.up(q);
    expect(query).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith(expect.stringMatching(/^SELECT/));
  });

  it('bloquea una columna sin la FK requerida', async () => {
    const q = {
      hasColumn: () => Promise.resolve(true),
      query: () => Promise.resolve([]),
    } as unknown as QueryRunner;
    await expect(migration.up(q)).rejects.toThrow('incompatible');
  });
});
