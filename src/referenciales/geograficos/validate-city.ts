import { BadRequestException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

export async function validateCity(
  manager: EntityManager,
  city?: number | null,
  department?: number | null,
): Promise<void> {
  if (city == null && department == null) return;
  if (
    city &&
    department &&
    Number.isInteger(city) &&
    Number.isInteger(department)
  ) {
    const rows: unknown[] = await manager.query(
      'SELECT id FROM ciudades WHERE id = ? AND departamento_id = ?',
      [city, department],
    );
    if (rows.length) return;
  }
  throw new BadRequestException(
    'Seleccione una ciudad del departamento indicado.',
  );
}
