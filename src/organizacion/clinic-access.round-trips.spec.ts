import type { DataSource } from 'typeorm';
import { ClinicAccessService } from './clinic-access.service';

/**
 * Rendimiento QA (etapa 0) — viajes a MariaDB por resolución de acceso clínico.
 * Cada llamada autenticada con X-Clinic-Id pasa por ClinicContextGuard → resolve().
 * En QA cada viaje cuesta ~213 ms (medido), por eso se fija el número exacto.
 */
describe('ClinicAccessService — viajes a la base por resolución', () => {
  const query = jest.fn<Promise<unknown>, [string, unknown[]]>();
  const service = new ClinicAccessService({ query } as unknown as DataSource);

  /** Viajes con membresía activa (roles presentes). Etapa 0: 2. C4: 1. */
  const VIAJES_CON_ACCESO = 1;

  beforeEach(() => query.mockReset());

  it('con acceso: número fijo de viajes', async () => {
    query.mockResolvedValue([
      {
        kind: 'role',
        membership_id: 7,
        clinic_id: 11,
        clinic_name: 'Mia',
        clinic_code: null,
        role_code: 'clinic_admin',
        role_name: 'Admin',
        perm_code: null,
      },
      { kind: 'perm', clinic_id: 11, perm_code: 'clinic.members.read' },
    ]);
    await expect(service.resolve(4, 11)).resolves.toMatchObject({
      clinic_id: 11,
      permissions: ['clinic.members.read'],
    });
    expect(query).toHaveBeenCalledTimes(VIAJES_CON_ACCESO);
  });

  it('sin acceso: un solo viaje y null', async () => {
    query.mockResolvedValue([]);
    await expect(service.resolve(4, 11)).resolves.toBeNull();
    expect(query).toHaveBeenCalledTimes(1);
  });
});
