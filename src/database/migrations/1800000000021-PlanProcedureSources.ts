import type { MigrationInterface, QueryRunner } from 'typeorm';

export class PlanProcedureSources1800000000021 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    // MySQL confirma DDL implícitamente. Reanudar si se cortó después del primer ALTER.
    if (!(await q.hasColumn('plan_items', 'clinic_procedure_id'))) {
      await q.query(`ALTER TABLE plan_items
        MODIFY procedure_id INT UNSIGNED NULL,
        ADD clinic_procedure_id INT UNSIGNED NULL,
        ADD procedure_snapshot JSON NULL,
        ADD CONSTRAINT fk_plan_item_local FOREIGN KEY (clinic_id, clinic_procedure_id)
          REFERENCES clinic_procedures(clinic_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
        ADD CONSTRAINT chk_plan_item_source CHECK
          ((procedure_id IS NULL) <> (clinic_procedure_id IS NULL))`);
    }
    // El lector anterior mostraba el nombre global. No atribuirle el alias actual de la clínica.
    await q.query(`UPDATE plan_items i JOIN procedure_catalog p ON p.id=i.procedure_id
      SET i.procedure_snapshot=JSON_OBJECT('code',p.code,'name',p.name,'requires',p.requires,
        'result_finding_type_id',p.result_finding_type_id,'source','global','legacy',1)
      WHERE i.procedure_snapshot IS NULL`);
    await q.query(
      'ALTER TABLE plan_items MODIFY procedure_snapshot JSON NOT NULL',
    );
  }

  down(): Promise<void> {
    throw new Error(
      'Reversión bloqueada para preservar procedimientos e historial.',
    );
  }
}
