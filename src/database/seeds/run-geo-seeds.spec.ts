import {
  applyGeoDataset,
  loadDefaultGeoDataset,
  runGeoSeeds,
  validateGeoDataset,
} from './run-geo-seeds';

describe('run-geo-seeds (Paraguay INE CNPV 2022 + tipos_documento)', () => {
  it('valida el dataset completo INE CNPV 2022: Paraguay, 17 departamentos + Asunción (capital), 263 distritos y 5 tipos_documento', () => {
    const dataset = loadDefaultGeoDataset();
    const { errors, homonyms } = validateGeoDataset(dataset);
    expect(errors).toEqual([]);
    expect(homonyms).toEqual([
      { nombre: 'bella vista', departamentos: ['07', '13'] },
    ]);
    expect(dataset.paises).toHaveLength(1);
    expect(dataset.paises[0]).toMatchObject({
      nombre: 'Paraguay',
      codigo_aplicacion: 'py',
      codigo_oficial: 'PRY',
    });
    expect(dataset.departamentos).toHaveLength(18);
    expect(
      dataset.departamentos.find((d) => d.codigo_oficial === '00'),
    ).toMatchObject({ nombre: 'Asunción', tipo: 'capital' });
    expect(dataset.ciudades).toHaveLength(263);
    expect(
      dataset.ciudades.find((c) => c.codigo_oficial === '0000'),
    ).toMatchObject({
      nombre: 'ASUNCIÓN',
      departamento_codigo_oficial: '00',
    });
    expect(
      dataset.ciudades.find((c) => c.codigo_oficial === '1511'),
    ).toMatchObject({
      nombre: 'NUEVA ASUNCIÓN',
      departamento_codigo_oficial: '15',
    });
    expect(
      dataset.ciudades.find((c) => c.codigo_oficial === '1007')?.nombre,
    ).toBe("JUAN E. O'LEARY");
    expect(
      dataset.ciudades.find((c) => c.codigo_oficial === '0914')?.nombre,
    ).toBe('TEBICUARY-MÍ');
    expect(dataset.tiposDocumento).toHaveLength(5);
  });

  it('rechaza si Asunción se asigna al departamento Central (11)', () => {
    const dataset = loadDefaultGeoDataset();
    dataset.ciudades.push({
      departamento_codigo_oficial: '11',
      codigo_aplicacion: 'py-11-asuncion',
      codigo_oficial: '1199',
      nombre: 'Asunción',
    });
    const { errors } = validateGeoDataset(dataset);
    expect(errors.some((e) => /Central/i.test(e))).toBe(true);
  });

  it('dry-run no se conecta a la base', async () => {
    const connector = jest.fn();
    const report = await runGeoSeeds(['--dry-run'], {}, connector, jest.fn());
    expect(connector).not.toHaveBeenCalled();
    expect(report.mode).toBe('dry-run');
    expect(report.departamentos.expected).toBe(18);
    expect(report.tipos_documento.expected).toBe(5);
  });

  it('es idempotente: segunda ejecución inserta 0 y reporta todo existente', async () => {
    const seen = {
      paises: new Set<string>(),
      departamentos: new Set<string>(),
      ciudades: new Set<string>(),
      tipos_documento: new Set<string>(),
    };
    const query = jest.fn(async (sql: string, params: readonly unknown[] = []) => {
      if (sql === 'START TRANSACTION' || sql === 'COMMIT' || sql === 'ROLLBACK') {
        return {};
      }
      if (sql.startsWith('INSERT INTO `paises`')) {
        const k = String(params[1]);
        if (seen.paises.has(k)) return { affectedRows: 0 };
        seen.paises.add(k);
        return { affectedRows: 1 };
      }
      if (sql.startsWith('INSERT INTO `departamentos`')) {
        const k = String(params[2]);
        if (seen.departamentos.has(k)) return { affectedRows: 0 };
        seen.departamentos.add(k);
        return { affectedRows: 1 };
      }
      if (sql.startsWith('INSERT INTO `ciudades`')) {
        const k = String(params[2]);
        if (seen.ciudades.has(k)) return { affectedRows: 0 };
        seen.ciudades.add(k);
        return { affectedRows: 1 };
      }
      if (sql.startsWith('INSERT INTO `tipos_documento`')) {
        const k = String(params[0]);
        if (seen.tipos_documento.has(k)) return { affectedRows: 0 };
        seen.tipos_documento.add(k);
        return { affectedRows: 1 };
      }
      throw new Error(`SQL no esperado: ${sql}`);
    });

    const dataset = loadDefaultGeoDataset();
    const first = await applyGeoDataset({ query }, dataset);
    expect(first.paises.inserted).toBe(1);
    expect(first.departamentos.inserted).toBe(18);
    expect(first.ciudades.inserted).toBe(263);
    expect(first.tipos_documento.inserted).toBe(5);

    const second = await applyGeoDataset({ query }, dataset);
    expect(second.paises.inserted).toBe(0);
    expect(second.paises.existing).toBe(1);
    expect(second.departamentos.inserted).toBe(0);
    expect(second.departamentos.existing).toBe(18);
    expect(second.ciudades.inserted).toBe(0);
    expect(second.ciudades.existing).toBe(263);
    expect(second.tipos_documento.inserted).toBe(0);
    expect(second.tipos_documento.existing).toBe(5);
  });
});
