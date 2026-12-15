import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ClinicalCity1800000000020 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    // El ALTER puede estar confirmado aunque TypeORM no haya registrado la migración.
    if (await q.hasColumn('clinic_personas', 'ciudad_id')) {
      const rows: unknown = await q.query(`SELECT 1
        FROM information_schema.COLUMNS c
        JOIN information_schema.KEY_COLUMN_USAGE k
          ON k.TABLE_SCHEMA=c.TABLE_SCHEMA AND k.TABLE_NAME=c.TABLE_NAME
          AND k.COLUMN_NAME=c.COLUMN_NAME
        JOIN information_schema.REFERENTIAL_CONSTRAINTS r
          ON r.CONSTRAINT_SCHEMA=k.TABLE_SCHEMA AND r.TABLE_NAME=k.TABLE_NAME
          AND r.CONSTRAINT_NAME=k.CONSTRAINT_NAME
        WHERE c.TABLE_SCHEMA=DATABASE() AND c.TABLE_NAME='clinic_personas'
          AND c.COLUMN_NAME='ciudad_id' AND c.IS_NULLABLE='YES'
          AND c.DATA_TYPE='int' AND c.COLUMN_TYPE LIKE '%unsigned'
          AND k.CONSTRAINT_NAME='fk_clinic_personas_ciudad'
          AND k.REFERENCED_TABLE_SCHEMA=DATABASE()
          AND k.REFERENCED_TABLE_NAME='ciudades' AND k.REFERENCED_COLUMN_NAME='id'
          AND r.DELETE_RULE='RESTRICT' AND r.UPDATE_RULE='RESTRICT'`);
      if (!Array.isArray(rows) || rows.length !== 1)
        throw new Error(
          'clinic_personas.ciudad_id incompatible con migración 20',
        );
      return;
    }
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
