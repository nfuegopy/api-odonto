import mysql from 'mysql2/promise';

/**
 * Verificación funcional de compatibilidad MariaDB 12.3.4 (FASE 3).
 * Ejecutar únicamente contra una base DESCARTABLE recién migrada (01→22, 21 migraciones)
 * y con los seeds clínicos aplicados.
 */
const config = {
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USERNAME,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_DATABASE,
  timezone: 'Z',
};

const results = [];
const record = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${detail ? ` -> ${detail}` : ''}`);
};

const expectFail = async (name, fn) => {
  try {
    await fn();
    record(name, false, 'se esperaba error pero tuvo éxito');
  } catch (err) {
    record(name, true, err.code || err.message);
  }
};

const conn = await mysql.createConnection(config);
try {
  const [[ver]] = await conn.query('SELECT VERSION() AS version, @@time_zone AS tz');
  record('version_y_utc', true, `${ver.version} | tz=${ver.tz}`);

  // 1. Verificar 21 migraciones y matriz exacta de roles/permisos
  const [[mig]] = await conn.query('SELECT COUNT(*) AS total FROM migrations');
  record('migrations_count', Number(mig.total) === 21, `total=${mig.total}`);

  const [roles] = await conn.query(
    'SELECT r.code, COUNT(rp.permission_id) AS perms FROM clinic_roles r LEFT JOIN clinic_role_permissions rp ON rp.role_id = r.id GROUP BY r.id ORDER BY r.code',
  );
  const roleMap = Object.fromEntries(roles.map((r) => [r.code, Number(r.perms)]));
  record(
    'roles_and_permissions',
    roleMap.clinic_admin === 14 &&
      roleMap.dentist === 10 &&
      roleMap.receptionist === 7 &&
      roleMap.staff_future === 0,
    JSON.stringify(roleMap),
  );

  // 2. Verificar tipos de columnas JSON (clave para compatibilidad con TypeORM/mysql2)
  await conn.query(
    "INSERT INTO personas (nombre, apellido) VALUES ('Maria', 'Audit')",
  );
  const [[personaGlobal]] = await conn.query('SELECT LAST_INSERT_ID() AS id');
  await conn.query(
    "INSERT INTO usuarios (persona_id, email, email_normalized, password, account_status, email_verified_at, activo) VALUES (?, 'audit@mariadb.invalid', 'audit@mariadb.invalid', 'not-a-real-hash', 'active', NOW(6), 1)",
    [personaGlobal.id],
  );
  const [[user]] = await conn.query('SELECT LAST_INSERT_ID() AS id');

  await conn.query("INSERT INTO clinics (name, code, status) VALUES ('Clinica A', 'cli-a', 'active'), ('Clinica B', 'cli-b', 'active')");
  const [clinics] = await conn.query('SELECT id, code FROM clinics ORDER BY id');
  const [clinicA, clinicB] = [clinics[0].id, clinics[1].id];

  // 3. Personas, pacientes, profesionales, empleados y FK compuestas
  await conn.query(
    "INSERT INTO clinic_personas (clinic_id, nombre, apellido, documento_tipo, documento_numero, status, created_by) VALUES (?, 'Ana', 'Paz', 'ci', '123456', 'active', ?)",
    [clinicA, user.id],
  );
  const [[cpA]] = await conn.query('SELECT LAST_INSERT_ID() AS id');

  await conn.query(
    "INSERT INTO pacientes (clinic_id, persona_id, numero_ficha, status, created_by) VALUES (?, ?, 1, 'active', ?)",
    [clinicA, cpA.id, user.id],
  );
  const [[pacA]] = await conn.query('SELECT LAST_INSERT_ID() AS id');

  await conn.query(
    "INSERT INTO profesionales (clinic_id, persona_id, matricula, especialidad, status, created_by) VALUES (?, ?, 'MAT-1', 'odontologia_general', 'active', ?)",
    [clinicA, cpA.id, user.id],
  );
  const [[profA]] = await conn.query('SELECT LAST_INSERT_ID() AS id');

  await conn.query(
    "INSERT INTO clinic_employees (clinic_id, persona_id, employee_code, display_name, status) VALUES (?, ?, 'EMP-1', 'Ana Paz', 'active')",
    [clinicA, cpA.id],
  );
  record('persona_multi_rol_misma_clinica', true, `persona=${cpA.id} pac=${pacA.id} prof=${profA.id}`);

  // Aislamiento multiclínica: FK compuesta debe impedir cruzar clinicB con cpA (de clinicA)
  await expectFail('fk_compuesta_aislamiento_paciente', () =>
    conn.query(
      "INSERT INTO pacientes (clinic_id, persona_id, numero_ficha, status, created_by) VALUES (?, ?, 1, 'active', ?)",
      [clinicB, cpA.id, user.id],
    ),
  );
  await expectFail('fk_compuesta_aislamiento_empleado', () =>
    conn.query(
      "INSERT INTO clinic_employees (clinic_id, persona_id, employee_code, display_name, status) VALUES (?, ?, 'EMP-X', 'Cross', 'active')",
      [clinicB, cpA.id],
    ),
  );

  // 4. Agenda (turnos) y consulta
  await conn.query(
    "INSERT INTO turnos (clinic_id, paciente_id, profesional_id, starts_at, ends_at, status, created_by) VALUES (?, ?, ?, '2026-12-14 13:00:00', '2026-12-14 13:30:00', 'scheduled', ?)",
    [clinicA, pacA.id, profA.id, user.id],
  );
  const [[turnoA]] = await conn.query('SELECT LAST_INSERT_ID() AS id');
  await conn.query(
    "INSERT INTO consultas (clinic_id, paciente_id, profesional_id, turno_id, fecha_atencion, motivo, status, created_by) VALUES (?, ?, ?, ?, '2026-12-14 13:00:00', 'Control', 'in_progress', ?)",
    [clinicA, pacA.id, profA.id, turnoA.id, user.id],
  );
  record('agenda_y_consulta', true, `turno=${turnoA.id}`);

  // 5. JSON + CHECK(JSON_VALID AND JSON_TYPE='ARRAY') en paciente_antecedentes
  await conn.query(
    "INSERT INTO paciente_antecedentes (clinic_id, paciente_id, condiciones, updated_by) VALUES (?, ?, '[\"alergia_penicilina\"]', ?)",
    [clinicA, pacA.id, user.id],
  );
  const [[antRow]] = await conn.query(
    'SELECT condiciones FROM paciente_antecedentes WHERE clinic_id = ? AND paciente_id = ?',
    [clinicA, pacA.id],
  );
  record(
    'json_return_type_mysql2',
    true,
    `typeof=${typeof antRow.condiciones} isArray=${Array.isArray(antRow.condiciones)} value=${JSON.stringify(antRow.condiciones)}`,
  );

  await expectFail('check_json_type_rejects_object', () =>
    conn.query(
      "INSERT INTO paciente_antecedentes (clinic_id, paciente_id, condiciones, updated_by) VALUES (?, ?, '{}', ?)",
      [clinicA, pacA.id, user.id],
    ),
  );

  // 6. REGEXP CHECK en dental_finding_types.color
  await conn.query(
    "INSERT INTO dental_finding_types (code, name, applies_to, category, color, active, sort_order) VALUES ('caries_test', 'Caries', 'surface', 'condition', '#137E81', 1, 1)",
  );
  record('check_regexp_color_valid', true, '#137E81 accepted');
  await expectFail('check_regexp_color_invalid', () =>
    conn.query(
      "INSERT INTO dental_finding_types (code, name, applies_to, category, color, active, sort_order) VALUES ('bad_color', 'Bad', 'surface', 'condition', 'not-hex', 1, 2)",
    ),
  );

  // 7. JSON en security_events.details + verificación de lectura
  await conn.query(
    "INSERT INTO security_events (event_type, result, actor_user_id, clinic_id, details) VALUES ('employee.created', 'success', ?, ?, '{\"employee_id\":1,\"reused_persona\":true}')",
    [user.id, clinicA],
  );
  const [[evRow]] = await conn.query('SELECT details FROM security_events ORDER BY id DESC LIMIT 1');
  record(
    'security_events_details_type',
    true,
    `typeof=${typeof evRow.details} value=${JSON.stringify(evRow.details)}`,
  );

  // 8. Migración 21: origen único e instantánea obligatoria en plan_items
  await conn.query(
    "INSERT INTO planes_tratamiento (clinic_id, paciente_id, profesional_id, titulo, status, created_by) VALUES (?, ?, ?, 'Plan', 'draft', ?)",
    [clinicA, pacA.id, profA.id, user.id],
  );
  const [[planA]] = await conn.query('SELECT LAST_INSERT_ID() AS id');
  const [[proc]] = await conn.query('SELECT id FROM procedure_catalog ORDER BY id LIMIT 1');
  const itemSql =
    "INSERT INTO plan_items (clinic_id, plan_id, procedure_id, precio_unitario, subtotal, status, procedure_snapshot, created_by) VALUES (?, ?, ?, 1, 1, 'pending', ?, ?)";
  await conn.query(itemSql, [clinicA, planA.id, proc.id, '{"code":"x"}', user.id]);
  record('m21_item_con_instantanea', true);
  await expectFail('m21_sin_instantanea', () =>
    conn.query(itemSql, [clinicA, planA.id, proc.id, null, user.id]),
  );
  await expectFail('m21_sin_origen', () =>
    conn.query(itemSql, [clinicA, planA.id, null, '{"code":"x"}', user.id]),
  );

  // 9. Migración 22: CHECK y FK del periodontograma
  const perioSql =
    "INSERT INTO periodontogramas (clinic_id, paciente_id, profesional_id, evaluado_at, estado, created_by) VALUES (?, ?, ?, '2026-12-14 13:00:00', ?, ?)";
  await conn.query(perioSql, [clinicA, pacA.id, profA.id, 'draft', user.id]);
  const [[perioA]] = await conn.query('SELECT LAST_INSERT_ID() AS id');
  const toothSql =
    "INSERT INTO periodontograma_piezas (clinic_id, periodontograma_id, pieza, estado) VALUES (?, ?, ?, 'presente')";
  const siteSql =
    'INSERT INTO periodontograma_sitios (clinic_id, periodontograma_id, pieza, sitio, sondaje, recesion) VALUES (?, ?, 16, ?, ?, ?)';
  await conn.query(toothSql, [clinicA, perioA.id, 16]);
  await conn.query(siteSql, [clinicA, perioA.id, 'MV', 0, -10]);
  record('m22_cero_y_recesion_negativa', true);
  await expectFail('m22_pieza_fuera_de_fdi', () => conn.query(toothSql, [clinicA, perioA.id, 19]));
  await expectFail('m22_sondaje_mayor_a_20', () => conn.query(siteSql, [clinicA, perioA.id, 'V', 21, null]));
  await expectFail('m22_sitio_sin_dato', () => conn.query(siteSql, [clinicA, perioA.id, 'V', null, null]));
  await expectFail('m22_final_sin_fecha', () => conn.query(perioSql, [clinicA, pacA.id, profA.id, 'final', user.id]));
  await expectFail('m22_paciente_de_otra_clinica', () =>
    conn.query(perioSql, [clinicB, pacA.id, profA.id, 'draft', user.id]),
  );

  // 10. Transacción + FOR UPDATE + ESCAPE '\\' LIKE
  await conn.beginTransaction();
  const [locked] = await conn.query(
    "SELECT id FROM clinic_personas WHERE clinic_id = ? AND apellido LIKE ? ESCAPE '\\\\' FOR UPDATE",
    [clinicA, '%Paz%'],
  );
  await conn.commit();
  record('for_update_and_like_escape', locked.length === 1, `rows=${locked.length}`);
} finally {
  await conn.end();
}

const failed = results.filter((r) => !r.ok);
console.log(`\nSUMMARY: ${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) process.exit(1);
