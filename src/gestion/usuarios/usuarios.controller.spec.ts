import { RequestMethod } from '@nestjs/common';
import {
  GUARDS_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
} from '@nestjs/common/constants';
import {
  UsuariosController,
  toPublicUsuario,
  toPublicPaginatedUsuarios,
} from './usuarios.controller';
import { UsuariosService } from './usuarios.service';
import { Usuario } from './entities/usuario.entity';
import { CreateUsuarioDto } from './dto/create-usuario.dto';
import { UpdateUsuarioDto } from './dto/update-usuario.dto';
import { PaginacionDto } from '../../common/dto/paginacion.dto';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { MenuRolGuard } from '../../common/guards/menu-rol.guard';
import { PERMISO_KEY } from '../../common/decorators/permiso.decorator';

jest.mock('../../common/guards/menu-rol.guard', () => ({
  MenuRolGuard: class {},
}));

const BCRYPT_FIXTURE_HASH =
  '$2b$10$fictitiousHashValueForRegressionTesting9876543210abcdefgh';
const SECOND_BCRYPT_FIXTURE_HASH =
  '$2b$10$anotherFictitiousHashForPaginationRegressionTest123456789';
const OPAQUE_REFRESH_FIXTURE = 'fictitious_refresh_token_secret_value_01';
const OPAQUE_RESET_FIXTURE = 'fictitious_reset_token_secret_value_02';
const JWT_ACCESS_FIXTURE = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.fictitious.sig';
const NESTED_SECRET_FIXTURE = 'nested_secret_should_never_leak';

function buildSensitiveUsuarioEntity(
  overrides: Record<string, unknown> = {},
): Usuario & Record<string, unknown> {
  return {
    id: 7,
    email: 'odontologa@example.test',
    email_normalized: 'odontologa@example.test',
    password: BCRYPT_FIXTURE_HASH,
    persona_id: 3,
    rol_id: 1,
    fecha_creacion: new Date('2026-11-18T12:00:00.000Z'),
    account_status: 'active',
    email_verified_at: new Date('2026-11-18T12:05:00.000Z'),
    email_version: 1,
    authz_version: 2,
    activo: true,
    es_temporal: false,
    persona: {
      id: 3,
      nombre: 'Laura',
      apellido: 'Méndez',
      telefono: '0981123456',
      direccion: 'Av. Mariscal López 1234',
      ciudad_id: 10,
      ciudad: {
        id: 10,
        nombre: 'Asunción',
        departamento_id: 1,
        codigo_aplicacion: 'ASU',
        codigo_oficial: '00',
        internal_secret: NESTED_SECRET_FIXTURE,
      },
      documentos: [
        {
          id: 50,
          numero: '3456789',
          fecha_vencimiento: new Date('2030-12-31T00:00:00.000Z'),
          persona_id: 3,
          tipo_documento_id: 1,
          tipoDocumento: {
            id: 1,
            nombre: 'Cédula de Identidad',
            codigo: 'CI',
            secret_token: NESTED_SECRET_FIXTURE,
          },
          raw_token: NESTED_SECRET_FIXTURE,
        },
      ],
      secret_note: NESTED_SECRET_FIXTURE,
    },
    rol: {
      id: 1,
      nombre: 'Administrador',
      descripcion: 'Administrador del sistema',
      internal_api_key: NESTED_SECRET_FIXTURE,
    },
    // Campos sensibles y secretos ficticios que jamás deben exponerse:
    password_hash: BCRYPT_FIXTURE_HASH,
    refresh_token: OPAQUE_REFRESH_FIXTURE,
    reset_token: OPAQUE_RESET_FIXTURE,
    access_token: JWT_ACCESS_FIXTURE,
    token: OPAQUE_RESET_FIXTURE,
    token_hash: Buffer.from('deadbeefcafebabe0123456789abcdef', 'hex'),
    verification_token: 'fictitious_email_verification_secret',
    refreshTokens: [
      {
        id: 101,
        token_hash: Buffer.from('0123456789abcdef', 'hex'),
        revocado: false,
      },
    ],
    passwordResetTokens: [
      {
        id: 202,
        token_hash: Buffer.from('fedcba9876543210', 'hex'),
        usado: false,
      },
    ],
    secret: 'top_secret_credential',
    hashPassword: jest.fn(),
    ...overrides,
  } as unknown as Usuario & Record<string, unknown>;
}

function assertNoSensitiveDataLeaked(payload: unknown): void {
  const serialized = JSON.stringify(payload);
  expect(serialized).not.toContain(BCRYPT_FIXTURE_HASH);
  expect(serialized).not.toContain(SECOND_BCRYPT_FIXTURE_HASH);
  expect(serialized).not.toContain(OPAQUE_REFRESH_FIXTURE);
  expect(serialized).not.toContain(OPAQUE_RESET_FIXTURE);
  expect(serialized).not.toContain(JWT_ACCESS_FIXTURE);
  expect(serialized).not.toContain(NESTED_SECRET_FIXTURE);
  expect(serialized).not.toContain('fictitious_email_verification_secret');
  expect(serialized).not.toContain('top_secret_credential');
  expect(serialized).not.toContain('"password"');
  expect(serialized).not.toContain('"password_hash"');
  expect(serialized).not.toContain('"refresh_token"');
  expect(serialized).not.toContain('"reset_token"');
  expect(serialized).not.toContain('"access_token"');
  expect(serialized).not.toContain('"token"');
  expect(serialized).not.toContain('"token_hash"');
  expect(serialized).not.toContain('"verification_token"');
  expect(serialized).not.toContain('"refreshTokens"');
  expect(serialized).not.toContain('"passwordResetTokens"');
  expect(serialized).not.toContain('"secret"');
}

describe('UsuariosController (A4.1 — Protección de credenciales y proyección pública)', () => {
  let controller: UsuariosController;
  let usuariosService: {
    create: jest.Mock;
    findAll: jest.Mock;
    findOne: jest.Mock;
    update: jest.Mock;
    remove: jest.Mock;
  };

  beforeEach(() => {
    usuariosService = {
      create: jest.fn(),
      findAll: jest.fn(),
      findOne: jest.fn(),
      update: jest.fn(),
      remove: jest.fn(),
    };
    controller = new UsuariosController(
      usuariosService as unknown as UsuariosService,
    );
  });

  describe('Metadatos de ruta, guards y permisos', () => {
    it('conserva ruta /usuarios, JwtAuthGuard, MenuRolGuard y @RequierePermiso("/usuarios")', () => {
      expect(Reflect.getMetadata(PATH_METADATA, UsuariosController)).toBe(
        'usuarios',
      );
      expect(Reflect.getMetadata(GUARDS_METADATA, UsuariosController)).toEqual([
        JwtAuthGuard,
        MenuRolGuard,
      ]);
      expect(Reflect.getMetadata(PERMISO_KEY, UsuariosController)).toBe(
        '/usuarios',
      );
    });

    it.each([
      ['create', RequestMethod.POST, '/'],
      ['findAll', RequestMethod.GET, '/'],
      ['findOne', RequestMethod.GET, ':id'],
      ['update', RequestMethod.PATCH, ':id'],
      ['remove', RequestMethod.DELETE, ':id'],
    ] as const)(
      'conserva el contrato HTTP de %s (%s %s)',
      (methodName, requestMethod, expectedPath) => {
        const handler = UsuariosController.prototype[methodName];
        expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(
          requestMethod,
        );
        expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(expectedPath);
      },
    );
  });

  describe('POST /usuarios (create)', () => {
    it('proyecta solo campos públicos en alta, excluye password/secretos y no muta la entidad original', async () => {
      const entity = buildSensitiveUsuarioEntity({
        rol_id: null,
        rol: null,
        account_status: 'pending_email',
        activo: false,
        email_verified_at: null,
      });
      usuariosService.create.mockResolvedValue(entity);

      const dto: CreateUsuarioDto = {
        email: 'odontologa@example.test',
        password: 'PlaintextInputPassword!123',
        persona_id: 3,
      };

      const result = await controller.create(dto);

      expect(usuariosService.create).toHaveBeenCalledWith(dto);
      assertNoSensitiveDataLeaked(result);
      expect(result).toEqual({
        id: 7,
        email: 'odontologa@example.test',
        email_normalized: 'odontologa@example.test',
        persona_id: 3,
        rol_id: null,
        fecha_creacion: new Date('2026-11-18T12:00:00.000Z'),
        account_status: 'pending_email',
        email_verified_at: null,
        email_version: 1,
        authz_version: 2,
        activo: false,
        es_temporal: false,
        persona: {
          id: 3,
          nombre: 'Laura',
          apellido: 'Méndez',
          telefono: '0981123456',
          direccion: 'Av. Mariscal López 1234',
          ciudad_id: 10,
          ciudad: {
            id: 10,
            nombre: 'Asunción',
            departamento_id: 1,
            codigo_aplicacion: 'ASU',
            codigo_oficial: '00',
          },
          documentos: [
            {
              id: 50,
              numero: '3456789',
              fecha_vencimiento: new Date('2030-12-31T00:00:00.000Z'),
              persona_id: 3,
              tipo_documento_id: 1,
              tipoDocumento: {
                id: 1,
                nombre: 'Cédula de Identidad',
                codigo: 'CI',
              },
            },
          ],
        },
        rol: null,
      });

      // Verifica que la entidad original en memoria no fue mutada:
      expect(entity.password).toBe(BCRYPT_FIXTURE_HASH);
      expect(entity.refresh_token).toBe(OPAQUE_REFRESH_FIXTURE);
    });
  });

  describe('GET /usuarios/:id (findOne)', () => {
    it('proyecta solo campos públicos en detalle, preserva relaciones requeridas por frontend y oculta secretos', async () => {
      const entity = buildSensitiveUsuarioEntity();
      usuariosService.findOne.mockResolvedValue(entity);

      const result = await controller.findOne('7');

      expect(usuariosService.findOne).toHaveBeenCalledWith(7);
      assertNoSensitiveDataLeaked(result);
      expect('password' in result).toBe(false);
      expect(result).toEqual({
        id: 7,
        email: 'odontologa@example.test',
        email_normalized: 'odontologa@example.test',
        persona_id: 3,
        rol_id: 1,
        fecha_creacion: new Date('2026-11-18T12:00:00.000Z'),
        account_status: 'active',
        email_verified_at: new Date('2026-11-18T12:05:00.000Z'),
        email_version: 1,
        authz_version: 2,
        activo: true,
        es_temporal: false,
        persona: {
          id: 3,
          nombre: 'Laura',
          apellido: 'Méndez',
          telefono: '0981123456',
          direccion: 'Av. Mariscal López 1234',
          ciudad_id: 10,
          ciudad: {
            id: 10,
            nombre: 'Asunción',
            departamento_id: 1,
            codigo_aplicacion: 'ASU',
            codigo_oficial: '00',
          },
          documentos: [
            {
              id: 50,
              numero: '3456789',
              fecha_vencimiento: new Date('2030-12-31T00:00:00.000Z'),
              persona_id: 3,
              tipo_documento_id: 1,
              tipoDocumento: {
                id: 1,
                nombre: 'Cédula de Identidad',
                codigo: 'CI',
              },
            },
          ],
        },
        rol: {
          id: 1,
          nombre: 'Administrador',
          descripcion: 'Administrador del sistema',
        },
      });
      expect(entity.password).toBe(BCRYPT_FIXTURE_HASH);
    });
  });

  describe('GET /usuarios (findAll)', () => {
    it('preserva metadatos de paginación y sanitiza todos los elementos de data sin mutar entidades', async () => {
      const user1 = buildSensitiveUsuarioEntity();
      const user2 = buildSensitiveUsuarioEntity({
        id: 8,
        email: 'asistente@example.test',
        email_normalized: 'asistente@example.test',
        password: SECOND_BCRYPT_FIXTURE_HASH,
        rol_id: null,
        rol: null,
      });

      usuariosService.findAll.mockResolvedValue({
        data: [user1, user2],
        total: 15,
        page: 2,
        limit: 5,
        totalPages: 3,
      });

      const query: PaginacionDto = { page: 2, limit: 5 };
      const result = await controller.findAll(query);

      expect(usuariosService.findAll).toHaveBeenCalledWith(2, 5);
      expect(result.total).toBe(15);
      expect(result.page).toBe(2);
      expect(result.limit).toBe(5);
      expect(result.totalPages).toBe(3);
      expect(result.data).toHaveLength(2);

      assertNoSensitiveDataLeaked(result);
      for (const item of result.data) {
        expect('password' in item).toBe(false);
        expect('token_hash' in item).toBe(false);
        expect('refresh_token' in item).toBe(false);
        expect('reset_token' in item).toBe(false);
      }

      expect(result.data[0].id).toBe(7);
      expect(result.data[0].rol).toEqual({
        id: 1,
        nombre: 'Administrador',
        descripcion: 'Administrador del sistema',
      });
      expect(result.data[1].id).toBe(8);
      expect(result.data[1].rol).toBeNull();

      // Entidades originales intactas
      expect(user1.password).toBe(BCRYPT_FIXTURE_HASH);
      expect(user2.password).toBe(SECOND_BCRYPT_FIXTURE_HASH);
    });
  });

  describe('PATCH /usuarios/:id (update)', () => {
    it('proyecta solo campos públicos tras actualizar email o password, sin exponer el nuevo hash', async () => {
      const updatedEntity = buildSensitiveUsuarioEntity({
        email: 'nuevo@example.test',
        email_normalized: 'nuevo@example.test',
        password: SECOND_BCRYPT_FIXTURE_HASH,
        account_status: 'pending_email',
        activo: false,
        email_verified_at: null,
        email_version: 2,
        authz_version: 3,
      });
      usuariosService.update.mockResolvedValue(updatedEntity);

      const dto: UpdateUsuarioDto = {
        email: 'nuevo@example.test',
        password: 'NewPlaintextPassword!456',
      };

      const result = await controller.update('7', dto);

      expect(usuariosService.update).toHaveBeenCalledWith(7, dto);
      assertNoSensitiveDataLeaked(result);
      expect('password' in result).toBe(false);
      expect(result.email).toBe('nuevo@example.test');
      expect(result.email_version).toBe(2);
      expect(result.authz_version).toBe(3);
      expect(updatedEntity.password).toBe(SECOND_BCRYPT_FIXTURE_HASH);
    });
  });

  describe('DELETE /usuarios/:id (remove)', () => {
    it('delega la eliminación por id numérico y conserva la respuesta de confirmación', async () => {
      usuariosService.remove.mockResolvedValue({
        message: 'Usuario eliminado.',
      });

      await expect(controller.remove('7')).resolves.toEqual({
        message: 'Usuario eliminado.',
      });
      expect(usuariosService.remove).toHaveBeenCalledWith(7);
    });
  });

  describe('Helpers de proyección toPublicUsuario / toPublicPaginatedUsuarios', () => {
    it('soporta entidades mínimas sin relaciones hidratadas sin agregar claves sensibles ni fallar', () => {
      const minimalEntity = {
        id: 12,
        email: 'min@example.test',
        password: BCRYPT_FIXTURE_HASH,
        secret: 'hidden',
      } as unknown as Usuario;

      const projected = toPublicUsuario(minimalEntity);
      expect(projected).toEqual({
        id: 12,
        email: 'min@example.test',
      });
      assertNoSensitiveDataLeaked(projected);
    });

    it('maneja resultados paginados con lista vacía preservando metadatos', () => {
      const projected = toPublicPaginatedUsuarios({
        data: [],
        total: 0,
        page: 1,
        limit: 20,
        totalPages: 0,
      });

      expect(projected).toEqual({
        data: [],
        total: 0,
        page: 1,
        limit: 20,
        totalPages: 0,
      });
    });
  });
});
