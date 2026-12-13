import {
  DENTAL_FINDING_TYPES_SEED,
  PROCEDURE_CATALOG_SEED,
} from '../../clinica/clinical-catalogs';
import {
  applyClinicalSeeds,
  runClinicalSeeds,
} from './run-clinical-seeds';
import { connectionConfigFromEnv } from './run-seeds';

describe('run-clinical-seeds', () => {
  it('dry-run lista los 13 hallazgos y 12 procedimientos sin conectar a la base', async () => {
    const connector = jest.fn();
    const log = jest.fn();
    const report = await runClinicalSeeds(['--dry-run'], {}, connector, log);

    expect(connector).not.toHaveBeenCalled();
    expect(report.mode).toBe('dry-run');
    expect(report.plannedFindings).toBe(13);
    expect(report.plannedProcedures).toBe(12);
    expect(DENTAL_FINDING_TYPES_SEED).toHaveLength(13);
    expect(PROCEDURE_CATALOG_SEED).toHaveLength(12);
  });

  it('exige TLS verificado para MariaDB remoto (fail-closed) y mantiene pool=1', () => {
    expect(() =>
      connectionConfigFromEnv(
        {
          SEED_DB_HOST: 'srv2082.hstgr.io',
          SEED_DB_USER: 'u_qa',
          SEED_DB_PASSWORD: 'secret',
        },
        'u548533417_odonto_qa',
      ),
    ).toThrow(/DB_SSL=true es obligatorio/i);

    const cfg = connectionConfigFromEnv(
      {
        SEED_DB_HOST: 'srv2082.hstgr.io',
        SEED_DB_PORT: '3306',
        SEED_DB_USER: 'u_qa',
        SEED_DB_PASSWORD: 'secret',
        SEED_DB_SSL: 'true',
      },
      'u548533417_odonto_qa',
    );
    expect(cfg.ssl).toEqual({
      rejectUnauthorized: true,
      minVersion: 'TLSv1.2',
      servername: 'srv2082.hstgr.io',
    });
    expect(cfg.extra).toMatchObject({
      connectionLimit: 1,
      idleTimeout: 10_000,
    });
  });

  it('es idempotente: primera pasada inserta 13/12 y segunda pasada reporta 0 insertados y 13/12 existentes', async () => {
    const findings = new Set<string>();
    const procedures = new Set<string>();
    const query = jest.fn(async (sql: string, params: readonly unknown[] = []) => {
      if (sql === 'START TRANSACTION' || sql === 'COMMIT' || sql === 'ROLLBACK') {
        return {};
      }
      if (sql.startsWith('INSERT INTO `dental_finding_types`')) {
        const code = String(params[0]);
        if (findings.has(code)) return { affectedRows: 0 };
        findings.add(code);
        return { affectedRows: 1 };
      }
      if (sql.startsWith('INSERT INTO `procedure_catalog`')) {
        const code = String(params[0]);
        if (procedures.has(code)) return { affectedRows: 0 };
        procedures.add(code);
        return { affectedRows: 1 };
      }
      if (sql.includes('FROM `dental_finding_types` WHERE `code` IN')) {
        return [{ total: findings.size }];
      }
      if (sql.includes('FROM `procedure_catalog` WHERE `code` IN')) {
        return [{ total: procedures.size }];
      }
      throw new Error(`SQL no esperado en test: ${sql}`);
    });

    const first = await applyClinicalSeeds({ query });
    expect(first).toEqual({
      insertedFindings: 13,
      existingFindings: 0,
      insertedProcedures: 12,
      existingProcedures: 0,
    });

    const second = await applyClinicalSeeds({ query });
    expect(second).toEqual({
      insertedFindings: 0,
      existingFindings: 13,
      insertedProcedures: 0,
      existingProcedures: 12,
    });
  });
});
