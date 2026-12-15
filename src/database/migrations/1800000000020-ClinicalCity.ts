import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ClinicalCity1800000000020 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE clinic_personas
      ADD COLUMN ciudad_id INT UNSIGNED NULL,
      ADD CONSTRAINT fk_clinic_personas_ciudad FOREIGN KEY (ciudad_id)
      REFERENCES ciudades(id) ON DELETE RESTRICT ON UPDATE RESTRICT`);
  }

  down(): Promise<void> {
    throw new Error(
      'Conservar la ciudad y la dirección histórica al revertir.',
    );
  }
}
