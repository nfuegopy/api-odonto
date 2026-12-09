import {
  BadRequestException,
  HttpStatus,
  RequestMethod,
  ServiceUnavailableException,
  ValidationPipe,
} from '@nestjs/common';
import {
  GUARDS_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
} from '@nestjs/common/constants';
import { ConfigService } from '@nestjs/config';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { CambiarPasswordDto } from './dto/cambiar-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { CreateUsuarioDto } from '../gestion/usuarios/dto/create-usuario.dto';
import { UpdateUsuarioDto } from '../gestion/usuarios/dto/update-usuario.dto';
import { UsuariosService } from '../gestion/usuarios/usuarios.service';
import { RegisterDto } from './dto/register.dto';
import { EmailVerificationService } from '../identidad/email-verification.service';
import { PlatformRolesService } from '../identidad/platform-roles.service';
import {
  ClinicAccessService,
  ClinicSchemaMissingError,
} from '../organizacion/clinic-access.service';

jest.mock('../common/guards/menu-rol.guard', () => ({
  MenuRolGuard: class {},
}));

const auth = {
  login: jest.fn(),
  validateUser: jest.fn(),
  forgotPassword: jest.fn(),
};
const users = {
  create: jest.fn(),
  findOne: jest.fn(),
  findOrCreateGoogleUser: jest.fn(),
};
const platformRoles = { activeCodes: jest.fn() };
const clinicAccess = { activeMemberships: jest.fn() };
const verification = {
  register: jest.fn(),
  resend: jest.fn(),
  confirm: jest.fn(),
};
const controller = new AuthController(
  auth as unknown as AuthService,
  users as unknown as UsuariosService,
  new ConfigService({}),
  verification as unknown as EmailVerificationService,
  platformRoles as unknown as PlatformRolesService,
  clinicAccess as unknown as ClinicAccessService,
);
const pipe = new ValidationPipe({
  transform: true,
  whitelist: true,
  forbidNonWhitelisted: true,
});
const validateBody = <T>(metatype: new () => T, value: object): Promise<T> =>
  pipe.transform(value, { type: 'body', metatype });

beforeEach(() => {
  jest.clearAllMocks();
  platformRoles.activeCodes.mockResolvedValue([]);
  clinicAccess.activeMemberships.mockResolvedValue([]);
});

describe('Bcrypt UTF-8 limit for new passwords', () => {
  const existingPassword = 'a'.repeat(73);
  const cases = [
    {
      route: 'create',
      dto: CreateUsuarioDto,
      body: { email: 'user@example.test', persona_id: 3 },
      field: 'password',
    },
    { route: 'update', dto: UpdateUsuarioDto, body: {}, field: 'password' },
    {
      route: 'change',
      dto: CambiarPasswordDto,
      body: { password_actual: existingPassword },
      field: 'nueva_password',
    },
    {
      route: 'reset',
      dto: ResetPasswordDto,
      body: { token: 'fixture' },
      field: 'nueva_password',
    },
  ];

  describe.each(cases)('$route', ({ dto, body, field }) => {
    const validate = (password: string) =>
      validateBody<object>(dto, { ...body, [field]: password });

    it.each(['a'.repeat(72), '🙂'.repeat(18)])(
      'accepts a 72-byte password (case %#)',
      async (password) => {
        await expect(validate(password)).resolves.toMatchObject({
          [field]: password,
        });
      },
    );

    it.each([existingPassword, '🙂'.repeat(18) + 'a'])(
      'rejects a 73-byte password (case %#)',
      async (password) => {
        await expect(validate(password)).rejects.toMatchObject({
          response: {
            message: ['La contraseña no puede superar los 72 bytes en UTF-8.'],
          },
        });
      },
    );
  });

  it('does not change validation for prior credentials at login or password change', async () => {
    await expect(
      validateBody(LoginDto, {
        email: 'user@example.test',
        password: existingPassword,
      }),
    ).resolves.toMatchObject({ password: existingPassword });
    await expect(
      validateBody(CambiarPasswordDto, {
        password_actual: existingPassword,
        nueva_password: 'fixture-password',
      }),
    ).resolves.toMatchObject({ password_actual: existingPassword });
  });
});

describe('Authenticated profile', () => {
  it('returns only profile fields and projects nested relations without credentials or account internals', async () => {
    const perfil = {
      id: 7,
      email: 'perfil@example.test',
      persona_id: 3,
      rol_id: 2,
      fecha_creacion: new Date('2026-01-01Z'),
      activo: true,
      es_temporal: false,
      persona: {
        id: 3,
        nombre: 'Perfil',
        apellido: 'Prueba',
        ciudad: { id: 4, nombre: 'Ciudad de prueba' },
        documentos: [{ id: 8, tipoDocumento: { id: 5, codigo: 'TEST' } }],
      },
      rol: { id: 2, nombre: 'Prueba', descripcion: null },
    };
    const cuenta = {
      ...perfil,
      password: 'fixture-bcrypt-hash',
      email_normalized: perfil.email,
      email_verified_at: new Date('2026-01-02Z'),
      account_status: 'active',
      authz_version: 4,
      email_version: 2,
      refresh_tokens: [{ token_hash: 'fixture-digest' }],
      persona: {
        ...perfil.persona,
        email_verification_tokens: ['fixture-secret'],
        ciudad: { ...perfil.persona.ciudad, secret: 'fixture-secret' },
        documentos: [
          {
            id: 8,
            password: 'fixture-secret',
            tipoDocumento: { id: 5, codigo: 'TEST', token: 'fixture-secret' },
          },
        ],
      },
      rol: { ...perfil.rol, api_secret: 'fixture-secret' },
    };
    users.findOne.mockResolvedValue(cuenta);

    await expect(controller.me({ id: 7 })).resolves.toEqual({
      ...perfil,
      platform_roles: [],
      memberships: [],
    });
    expect(users.findOne).toHaveBeenCalledWith(7);
    expect(cuenta.password).toBe('fixture-bcrypt-hash');
  });

  it('keeps GET me protected by the JWT guard and preserves a null role', async () => {
    const handler = AuthController.prototype.me;
    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe('me');
    expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(
      RequestMethod.GET,
    );
    expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toEqual([
      JwtAuthGuard,
    ]);
    users.findOne.mockResolvedValue({ id: 7, rol_id: null, rol: null });

    const perfil = await controller.me({ id: 7 });
    expect(JSON.parse(JSON.stringify(perfil))).toEqual({
      id: 7,
      rol_id: null,
      rol: null,
      platform_roles: [],
      memberships: [],
    });
  });

  it('adds the ACTIVE platform roles read from the database for the authenticated user only', async () => {
    users.findOne.mockResolvedValue({ id: 7, rol_id: null, rol: null });
    platformRoles.activeCodes.mockResolvedValue(['platform_admin']);
    const perfil = await controller.me({ id: 7 });
    expect(perfil.platform_roles).toEqual(['platform_admin']);
    // El id sale del usuario recargado en la base, no de datos del cliente.
    expect(platformRoles.activeCodes).toHaveBeenCalledWith(7);
  });
});

describe('V1-6 — own active memberships', () => {
  const mia = {
    membership_id: 98,
    clinic: { id: 11, name: 'Clinica Mia', code: 'mia' },
    roles: [{ code: 'dentist', name: 'Odontólogo' }],
    permissions: [],
  };

  it('GET /auth/memberships is JWT-protected and only queries the authenticated user', async () => {
    const handler = AuthController.prototype.listMemberships;
    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe('memberships');
    expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(
      RequestMethod.GET,
    );
    expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toEqual([
      JwtAuthGuard,
    ]);
    clinicAccess.activeMemberships.mockResolvedValue([mia]);
    await expect(controller.listMemberships({ id: 4 })).resolves.toEqual([mia]);
    expect(clinicAccess.activeMemberships).toHaveBeenCalledWith(4);
  });

  it('adds memberships to GET /auth/me (additive)', async () => {
    users.findOne.mockResolvedValue({ id: 4, rol_id: null, rol: null });
    clinicAccess.activeMemberships.mockResolvedValue([mia]);
    const perfil = await controller.me({ id: 4 });
    expect(perfil.memberships).toEqual([mia]);
    expect(perfil.platform_roles).toEqual([]);
  });

  it('returns [] when the clinic schema is missing, but rethrows other errors', async () => {
    clinicAccess.activeMemberships.mockRejectedValueOnce(
      new ClinicSchemaMissingError(),
    );
    await expect(controller.listMemberships({ id: 4 })).resolves.toEqual([]);
    clinicAccess.activeMemberships.mockRejectedValueOnce(new Error('boom'));
    await expect(controller.listMemberships({ id: 4 })).rejects.toThrow('boom');
  });
});

describe('Account email HTTP contract', () => {
  const rawEmail = '  A.B+Campaign@EXAMPLE.TEST  ';
  const email = 'a.b+campaign@example.test';
  const password = 'fixture-password';

  it('normalizes login before validating and forwards the canonical address', async () => {
    const user = { id: 7 };
    const tokens = { access_token: 'fixture.jwt', refresh_token: 'fixture' };
    auth.validateUser.mockResolvedValue(user);
    auth.login.mockResolvedValue(tokens);

    const dto = await validateBody(LoginDto, { email: rawEmail, password });
    await expect(controller.login(dto)).resolves.toEqual(tokens);
    expect(auth.validateUser).toHaveBeenCalledWith(email, password);
    expect(auth.login).toHaveBeenCalledWith(user);
  });

  it('normalizes the recovery address before passing it to the service', async () => {
    const dto = await validateBody(ForgotPasswordDto, { email: rawEmail });
    await controller.forgotPassword(dto);
    expect(auth.forgotPassword).toHaveBeenCalledWith(email);
  });

  it('public registration forwards only allowlisted fields and never calls the legacy admin creation', async () => {
    const dto = await validateBody(RegisterDto, {
      email: rawEmail,
      password,
      password_confirmation: password,
      nombre: '  Ana ',
      apellido: 'Prueba',
    });
    const response = await controller.register(dto);
    expect(response.code).toBe('REGISTRATION_RECEIVED');
    expect(verification.register).toHaveBeenCalledWith({
      email,
      password,
      nombre: 'Ana',
      apellido: 'Prueba',
    });
    expect(users.create).not.toHaveBeenCalled();
  });

  it('retains normalization in a partial update and allows other fields alone', async () => {
    await expect(
      validateBody(UpdateUsuarioDto, { email: rawEmail }),
    ).resolves.toEqual({ email });
    await expect(
      validateBody(UpdateUsuarioDto, { persona_id: 3 }),
    ).resolves.toEqual({ persona_id: 3 });
  });

  it.each([null, '3', { id: 3 }])(
    'rejects invalid persona_id %p',
    async (persona_id) => {
      await expect(
        validateBody(CreateUsuarioDto, { email, password, persona_id }),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        validateBody(UpdateUsuarioDto, { persona_id }),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );

  describe.each([
    LoginDto,
    ForgotPasswordDto,
    CreateUsuarioDto,
    UpdateUsuarioDto,
  ])('%p email validation', (Dto) => {
    it.each(
      [
        '',
        '  ',
        'a b@example.test',
        'a@b@example.test',
        'ñ@example.test',
        'a@éxample.test',
        'K@example.test',
        42,
        ['a@example.test'],
        { address: 'a@example.test' },
        null,
      ].map((invalidEmail) => [invalidEmail]),
    )('rejects invalid email %p', async (invalidEmail) => {
      const body =
        Dto === ForgotPasswordDto
          ? { email: invalidEmail }
          : { email: invalidEmail, password };
      await expect(validateBody(Dto, body)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });
  });

  describe.each([CreateUsuarioDto, UpdateUsuarioDto])('%p whitelist', (Dto) => {
    it.each([
      ['rol_id', 1],
      ['rol', { id: 1 }],
      ['permisos', ['admin']],
      ['account_status', 'active'],
      ['activo', true],
      ['email_verified_at', '2026-01-01'],
      ['email_version', 2],
      ['authz_version', 2],
      ['email_normalized', 'other@example.test'],
      ['es_temporal', true],
    ])('rejects client-controlled %s', async (field, value) => {
      await expect(
        validateBody(Dto, { email, password, [field]: value }),
      ).rejects.toMatchObject({
        response: { message: [`property ${field} should not exist`] },
      });
    });
  });
});

describe('Google OAuth disabled before Passport', () => {
  it.each([
    ['googleAuth', 'google'],
    ['googleCallback', 'google/callback'],
  ] as const)('%s rejects GET /auth/%s with 503', async (method, path) => {
    const handler = AuthController.prototype[method];
    expect(Reflect.getMetadata(PATH_METADATA, AuthController)).toBe('auth');
    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(path);
    expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(
      RequestMethod.GET,
    );
    expect(
      Reflect.getMetadata(GUARDS_METADATA, AuthController),
    ).toBeUndefined();
    expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toBeUndefined();

    const rejection = controller[method]();
    await expect(rejection).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(
      rejection.catch((error: ServiceUnavailableException) =>
        error.getResponse(),
      ),
    ).resolves.toEqual({
      statusCode: HttpStatus.SERVICE_UNAVAILABLE,
      message: 'Google OAuth no disponible.',
      error: 'Service Unavailable',
    });
    expect(auth.login).not.toHaveBeenCalled();
    expect(auth.validateUser).not.toHaveBeenCalled();
    expect(users.findOrCreateGoogleUser).not.toHaveBeenCalled();
  });
});
