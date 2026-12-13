import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migración 18 — Catálogo de procedimientos y precios propios por clínica.
 * (Respeta la numeración 17 reservada para `clinic_personas.ciudad_id`.)
 *
 * - Crea la tabla `clinic_procedures` aislada por `clinic_id`.
 * - `procedure_id IS NOT NULL` = override de un procedimiento global de `procedure_catalog`.
 * - `procedure_id IS NULL` = procedimiento exclusivo de la clínica.
 * - `dental_finding_types` permanece global para consistencia del odontograma FDI.
 * - No modifica `plan_items` históricos ni precios globales.
 * - Agrega de forma idempotente los permisos granulares:
 *   - `clinic.catalog.read`  → `clinic_admin`, `dentist`
 *   - `clinic.catalog.write` → `clinic_admin`
 */
export class ClinicProcedures1800000000018 implements MigrationInterface {
  name = 'ClinicProcedures1800000000018';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS \`clinic_procedures\` (
        \`id\` int unsigned NOT NULL AUTO_INCREMENT,
        \`clinic_id\` int unsigned NOT NULL,
        \`procedure_id\` int unsigned NULL,
        \`code\` varchar(40) NOT NULL,
        \`name\` varchar(150) NOT NULL,
        \`requires\` varchar(10) NOT NULL,
        \`default_price\` bigint unsigned NOT NULL DEFAULT 0,
        \`result_finding_type_id\` int unsigned NULL,
        \`active\` tinyint(1) NOT NULL DEFAULT 1,
        \`sort_order\` smallint unsigned NOT NULL DEFAULT 100,
        \`created_by\` int unsigned NOT NULL,
        \`updated_by\` int unsigned NULL,
        \`created_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updated_at\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_clinic_procedures_clinic_id_id\` (\`clinic_id\`, \`id\`),
        UNIQUE KEY \`uq_clinic_procedures_clinic_code\` (\`clinic_id\`, \`code\`),
        UNIQUE KEY \`uq_clinic_procedures_clinic_override\` (\`clinic_id\`, \`procedure_id\`),
        KEY \`idx_clinic_procedures_result_finding\` (\`result_finding_type_id\`),
        CONSTRAINT \`chk_clinic_procedures_requires\` CHECK (\`requires\` IN ('none', 'tooth', 'surface')),
        CONSTRAINT \`fk_clinic_procedures_clinic_id\` FOREIGN KEY (\`clinic_id\`) REFERENCES \`clinics\` (\`id\`) ON DELETE RESTRICT ON UPDATE RESTRICT,
        CONSTRAINT \`fk_clinic_procedures_procedure_id\` FOREIGN KEY (\`procedure_id\`) REFERENCES \`procedure_catalog\` (\`id\`) ON DELETE RESTRICT ON UPDATE RESTRICT,
        CONSTRAINT \`fk_clinic_procedures_result_finding\` FOREIGN KEY (\`result_finding_type_id\`) REFERENCES \`dental_finding_types\` (\`id\`) ON DELETE RESTRICT ON UPDATE RESTRICT,
        CONSTRAINT \`fk_clinic_procedures_created_by\` FOREIGN KEY (\`created_by\`) REFERENCES \`usuarios\` (\`id\`) ON DELETE RESTRICT ON UPDATE RESTRICT,
        CONSTRAINT \`fk_clinic_procedures_updated_by\` FOREIGN KEY (\`updated_by\`) REFERENCES \`usuarios\` (\`id\`) ON DELETE RESTRICT ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    const perms: Array<[string, string, string]> = [
      [
        'clinic.catalog.read',
        'Consultar catálogo de procedimientos',
        'Ver los procedimientos globales efectivos y los propios de la clínica activa.',
      ],
      [
        'clinic.catalog.write',
        'Administrar procedimientos de la clínica',
        'Personalizar precios/estado de procedimientos globales y crear/editar procedimientos propios de la clínica activa.',
      ],
    ];
    for (const [code, name, description] of perms) {
      await queryRunner.query(
        'INSERT INTO `clinic_permissions` (`code`, `name`, `description`) ' +
          'SELECT ?, ?, ? FROM DUAL WHERE NOT EXISTS ' +
          '(SELECT 1 FROM `clinic_permissions` WHERE `code` = ?)',
        [code, name, description, code],
      );
    }

    const grants: Array<[string, string]> = [
      ['clinic_admin', 'clinic.catalog.read'],
      ['clinic_admin', 'clinic.catalog.write'],
      ['dentist', 'clinic.catalog.read'],
    ];
    for (const [role, permission] of grants) {
      await queryRunner.query(
        'INSERT INTO `clinic_role_permissions` (`role_id`, `permission_id`) ' +
          'SELECT r.`id`, p.`id` FROM `clinic_roles` r JOIN `clinic_permissions` p ' +
          'ON r.`code` = ? AND p.`code` = ? ' +
          'WHERE NOT EXISTS (SELECT 1 FROM `clinic_role_permissions` x ' +
          'WHERE x.`role_id` = r.`id` AND x.`permission_id` = p.`id`)',
        [role, permission],
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const rows = (await queryRunner.query(
      'SELECT COUNT(*) AS total FROM `clinic_procedures`',
    )) as Array<{ total?: number | string }>;
    const total = Number(rows[0]?.total ?? 0);
    if (total > 0) {
      throw new Error(
        `Rollback rechazado en ClinicProcedures1800000000018: clinic_procedures tiene ${total} fila(s).`,
      );
    }
    await queryRunner.query('DROP TABLE IF EXISTS `clinic_procedures`');
    await queryRunner.query(
      "DELETE x FROM `clinic_role_permissions` x JOIN `clinic_permissions` p ON p.`id` = x.`permission_id` WHERE p.`code` IN ('clinic.catalog.read', 'clinic.catalog.write')",
    );
    await queryRunner.query(
      "DELETE FROM `clinic_permissions` WHERE `code` IN ('clinic.catalog.read', 'clinic.catalog.write')",
    );
  }
}
