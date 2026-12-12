import {
  isCheckConstraintViolation,
  jsonColumnTransformer,
} from '../json-transformer';

describe('Compatibilidad dual MySQL 8.0 / MariaDB 12.3 (JSON y CHECK)', () => {
  it('deserializa strings JSON provenientes de MariaDB preservando arrays, objetos y null', () => {
    expect(jsonColumnTransformer.from('["alergia_penicilina"]')).toEqual([
      'alergia_penicilina',
    ]);
    expect(
      jsonColumnTransformer.from('{"employee_id":1,"reused_persona":true}'),
    ).toEqual({ employee_id: 1, reused_persona: true });
    expect(jsonColumnTransformer.from('null')).toBeNull();
    expect(jsonColumnTransformer.from(null)).toBeNull();
    expect(jsonColumnTransformer.from(undefined)).toBeUndefined();
  });

  it('no vuelve a parsear valores ya deserializados por MySQL 8.0', () => {
    const arr = ['diabetes'];
    const obj = { total: 150000 };
    expect(jsonColumnTransformer.from(arr)).toBe(arr);
    expect(jsonColumnTransformer.from(obj)).toBe(obj);
  });

  it('falla de forma explícita ante JSON inválido sin exponer el contenido clínico', () => {
    const secretClinical = '{dato_clinico_corrupto';
    expect(() => jsonColumnTransformer.from(secretClinical)).toThrow(
      'Valor JSON inválido almacenado en base de datos.',
    );
    try {
      jsonColumnTransformer.from(secretClinical);
    } catch (err) {
      expect((err as Error).message).not.toContain('dato_clinico_corrupto');
    }
  });

  it('mantiene sin doble serialización el valor en to()', () => {
    const arr = ['hipertension'];
    expect(jsonColumnTransformer.to(arr)).toBe(arr);
    expect(jsonColumnTransformer.to(null)).toBeNull();
  });

  it('detecta violaciones CHECK por errno en MySQL 8 (3819) y MariaDB 12 (4025)', () => {
    // MySQL 8.0
    expect(
      isCheckConstraintViolation({
        driverError: { errno: 3819, code: 'ER_CHECK_CONSTRAINT_VIOLATED' },
      }),
    ).toBe(true);
    // MariaDB 12.x (mysql2 etiqueta errno 4025 con código simbólico erróneo)
    expect(
      isCheckConstraintViolation({
        driverError: {
          errno: 4025,
          sqlState: '23000',
          code: 'ER_INNODB_AUTOEXTEND_SIZE_OUT_OF_RANGE',
        },
      }),
    ).toBe(true);
    // Otros errores NO deben clasificarse como CHECK
    expect(
      isCheckConstraintViolation({
        driverError: { errno: 1062, sqlState: '23000', code: 'ER_DUP_ENTRY' },
      }),
    ).toBe(false);
    expect(
      isCheckConstraintViolation({
        driverError: { errno: 4025, sqlState: 'HY000' },
      }),
    ).toBe(false);
    expect(isCheckConstraintViolation(new Error('fallo interno'))).toBe(false);
  });
});
