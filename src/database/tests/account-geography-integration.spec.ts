import type { QueryRunner } from 'typeorm';
import { AccountAndGeographicKeys1800000000002 } from '../migrations/1800000000002-AccountAndGeographicKeys';

const tables = ['usuarios', 'paises', 'departamentos', 'ciudades'];
function mockRunner(blocked?: string, invalid = false) {
  const queries: string[] = [];
  const runner = { query: jest.fn(async (sql: string) => {
    queries.push(sql);
    if (!sql.startsWith('SELECT COUNT')) return undefined;
    const table = tables.find(t => sql.includes('`' + t + '`'));
    if (table === blocked && invalid) return [];
    return [{ total: table === blocked ? 1 : 0, row_count: table === blocked ? 1 : 0 }];
  }) } as unknown as QueryRunner;
  return { runner, queries };
}

describe('L2 migration 02 composition without database access', () => {
  for (const direction of ['up', 'down'] as const) {
    it.each(tables)(`${direction}: rejects nonempty %s before any DDL`, async table => {
      const { runner, queries } = mockRunner(table);
      await expect(new AccountAndGeographicKeys1800000000002()[direction](runner)).rejects.toThrow();
      expect(queries.every(q => q.startsWith('SELECT COUNT'))).toBe(true);
    });
    it.each(tables)(`${direction}: rejects unreadable %s before any DDL`, async table => {
      const { runner, queries } = mockRunner(table, true);
      await expect(new AccountAndGeographicKeys1800000000002()[direction](runner)).rejects.toThrow();
      expect(queries.every(q => q.startsWith('SELECT COUNT'))).toBe(true);
    });
    it(`${direction}: preflights all four tables and preserves DDL ordering`, async () => {
      const { runner, queries } = mockRunner();
      await new AccountAndGeographicKeys1800000000002()[direction](runner);
      expect(queries.slice(0, 4).every(q => q.startsWith('SELECT COUNT'))).toBe(true);
      expect(tables.every(t => queries.slice(0, 4).some(q => q.includes('`' + t + '`')))).toBe(true);
      const ddl = queries.filter(q => q.startsWith('ALTER TABLE'));
      const names = ddl.map(q => q.match(/^ALTER TABLE `([^`]+)`/)![1]);
      expect(names).toEqual(direction === 'up'
        ? [...Array(5).fill('usuarios'), 'paises', 'departamentos', 'ciudades']
        : ['ciudades', 'departamentos', 'paises', ...Array(5).fill('usuarios')]);
    });
  }
});
