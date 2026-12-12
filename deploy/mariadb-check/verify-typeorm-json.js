const { DataSource } = require('typeorm');
const { PacienteAntecedentes } = require('./dist/clinica/entities/paciente-antecedentes.entity');
const { PlanVersion } = require('./dist/clinica/entities/plan-version.entity');
const { SecurityEvent } = require('./dist/identidad/entities/security-event.entity');
const { Usuario } = require('./dist/gestion/usuarios/entities/usuario.entity');
const { Persona } = require('./dist/gestion/personas/entities/persona.entity');
const { Clinic } = require('./dist/organizacion/entities/clinic.entity');
const { ClinicInvitation } = require('./dist/organizacion/entities/clinic-invitation.entity');
const { isCheckConstraintViolation } = require('./dist/database/json-transformer');

/**
 * Prueba real de TypeORM (entidades compiladas + jsonColumnTransformer + CHECK)
 * ejecutada de forma idéntica contra MySQL 8.0.40 y MariaDB 12.3.4.
 */
(async () => {
  const ds = new DataSource({
    type: 'mysql',
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    username: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_DATABASE,
    timezone: 'Z',
    synchronize: false,
    entities: ['./dist/**/*.entity.js'],
  });

  await ds.initialize();
  try {
    const [{ version }] = await ds.query('SELECT VERSION() AS version');
    console.log(`ENGINE: ${version}`);

    await ds.query("INSERT INTO personas (nombre, apellido) VALUES ('Dual', 'Engine')");
    const [{ id: pId }] = await ds.query('SELECT LAST_INSERT_ID() AS id');
    await ds.query(
      "INSERT INTO usuarios (persona_id, email, email_normalized, password, account_status, email_verified_at, activo) VALUES (?, 'dual@test.invalid', 'dual@test.invalid', 'not-a-hash', 'active', NOW(6), 1)",
      [pId],
    );
    const [{ id: uId }] = await ds.query('SELECT LAST_INSERT_ID() AS id');
    await ds.query("INSERT INTO clinics (name, code, status) VALUES ('Clinica Dual', 'dual-1', 'active')");
    const [{ id: cId }] = await ds.query('SELECT LAST_INSERT_ID() AS id');
    await ds.query(
      "INSERT INTO clinic_personas (clinic_id, nombre, apellido, status, created_by) VALUES (?, 'Ana', 'Dual', 'active', ?)",
      [cId, uId],
    );
    const [{ id: cpId }] = await ds.query('SELECT LAST_INSERT_ID() AS id');
    await ds.query(
      "INSERT INTO pacientes (clinic_id, persona_id, numero_ficha, status, created_by) VALUES (?, ?, 1, 'active', ?)",
      [cId, cpId, uId],
    );
    const [{ id: pacId }] = await ds.query('SELECT LAST_INSERT_ID() AS id');
    await ds.query(
      "INSERT INTO profesionales (clinic_id, persona_id, matricula, especialidad, status, created_by) VALUES (?, ?, 'MAT-D1', 'odontologia_general', 'active', ?)",
      [cId, cpId, uId],
    );
    const [{ id: profId }] = await ds.query('SELECT LAST_INSERT_ID() AS id');
    await ds.query(
      "INSERT INTO planes_tratamiento (clinic_id, paciente_id, profesional_id, titulo, status, subtotal, descuento, total, moneda, created_by) VALUES (?, ?, ?, 'Plan Test', 'draft', 250000, 0, 250000, 'PYG', ?)",
      [cId, pacId, profId, uId],
    );
    const [{ id: planId }] = await ds.query('SELECT LAST_INSERT_ID() AS id');

    // 1. PacienteAntecedentes (JSON array)
    const antRepo = ds.getRepository(PacienteAntecedentes);
    const savedAnt = await antRepo.save(
      antRepo.create({
        clinic_id: cId,
        paciente_id: pacId,
        condiciones: ['diabetes', 'alergia_penicilina'],
        updated_by: uId,
      }),
    );
    const loadedAnt = await antRepo.findOneByOrFail({ id: savedAnt.id });
    if (
      !Array.isArray(loadedAnt.condiciones) ||
      loadedAnt.condiciones.join(',') !== 'diabetes,alergia_penicilina'
    ) {
      throw new Error(`condiciones inválido: ${typeof loadedAnt.condiciones}`);
    }
    console.log('PASS | paciente_antecedentes.condiciones -> array deserializado OK');

    // 2. SecurityEvent (JSON object + null)
    const evRepo = ds.getRepository(SecurityEvent);
    await evRepo.insert({
      event_type: 'employee.created',
      result: 'success',
      actor_user_id: uId,
      clinic_id: cId,
      details: { employee_id: 1, reused_persona: true },
    });
    await evRepo.insert({
      event_type: 'employee.status_changed',
      result: 'success',
      actor_user_id: uId,
      clinic_id: cId,
      details: null,
    });
    const evs = await evRepo.find({ order: { id: 'ASC' } });
    if (
      typeof evs[0].details !== 'object' ||
      evs[0].details === null ||
      evs[0].details.employee_id !== 1 ||
      evs[1].details !== null
    ) {
      throw new Error('security_events.details inválido');
    }
    console.log('PASS | security_events.details -> object y null OK');

    // 3. PlanVersion (JSON snapshot anidado)
    const pvRepo = ds.getRepository(PlanVersion);
    const savedPv = await pvRepo.save(
      pvRepo.create({
        clinic_id: cId,
        plan_id: planId,
        version: 1,
        evento: 'proposed',
        motivo: 'Propuesta inicial',
        snapshot: { version: 1, items: [{ codigo: 'RES-01', precio: 250000 }] },
        total: '250000',
        created_by: uId,
      }),
    );
    const loadedPv = await pvRepo.findOneByOrFail({ id: savedPv.id });
    if (
      typeof loadedPv.snapshot !== 'object' ||
      loadedPv.snapshot === null ||
      !Array.isArray(loadedPv.snapshot.items) ||
      loadedPv.snapshot.items[0].precio !== 250000
    ) {
      throw new Error('plan_versiones.snapshot inválido');
    }
    console.log('PASS | plan_versiones.snapshot -> object anidado OK');

    // 4. Violación CHECK real detectada por isCheckConstraintViolation
    let checkDetected = false;
    try {
      await ds.query(
        "INSERT INTO consultas (clinic_id, paciente_id, profesional_id, fecha_atencion, motivo, status, created_by) VALUES (?, ?, 999999, '2026-12-14 13:00:00', 'Bad', 'estado_invalido', ?)",
        [cId, pacId, uId],
      );
    } catch (err) {
      checkDetected = isCheckConstraintViolation(err);
      if (!checkDetected) {
        console.log(`CHECK errno=${err.errno} sqlState=${err.sqlState} code=${err.code}`);
        throw new Error('No se detectó violación CHECK real');
      }
    }
    console.log(`PASS | isCheckConstraintViolation -> ${checkDetected}`);
    console.log('ALL DUAL-ENGINE TYPEORM CHECKS PASSED');
  } finally {
    await ds.destroy();
  }
})().catch((e) => {
  console.error('FAIL:', e.message);
  process.exit(1);
});
