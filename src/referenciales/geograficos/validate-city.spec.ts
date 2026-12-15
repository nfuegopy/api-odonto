import type { EntityManager } from 'typeorm';
import { validateCity } from './validate-city';

describe('Ciudad y departamento', () => {
  const query = jest.fn();
  const manager = { query } as unknown as EntityManager;
  it('acepta la relación y consulta ambos identificadores', async () => {
    query.mockResolvedValueOnce([{ id: 9 }]);
    await validateCity(manager, 9, 4);
    expect(query).toHaveBeenCalledWith(expect.any(String), [9, 4]);
  });
  it('rechaza otra jurisdicción', async () => {
    query.mockResolvedValueOnce([]);
    await expect(validateCity(manager, 9, 5)).rejects.toThrow();
  });
  it('rechaza una ciudad sin departamento', async () => {
    await expect(validateCity(manager, 9)).rejects.toThrow();
  });
  it('permite conservar la ubicación histórica', async () => {
    await expect(validateCity(manager)).resolves.toBeUndefined();
  });
});
