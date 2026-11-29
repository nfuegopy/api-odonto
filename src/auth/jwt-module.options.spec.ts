import { JwtService } from '@nestjs/jwt';
import {
  buildJwtModuleOptions,
  DEFAULT_ACCESS_TOKEN_TTL,
  type JwtConfigReader,
} from './jwt-module.options';

const SECRET = 'test-only-secret-not-used-anywhere-else';

function configWith(
  values: Record<string, string | undefined>,
): JwtConfigReader {
  return { get: <T>(key: string) => values[key] as T | undefined };
}

function decode(
  service: JwtService,
  token: string,
): { iat: number; exp?: number } {
  return service.decode(token);
}

describe('F2 — expiración del access token (JwtModule)', () => {
  it('sin JWT_EXPIRES_IN usa 15 minutos y el token emitido vence a los 900 s', () => {
    const options = buildJwtModuleOptions(configWith({ JWT_SECRET: SECRET }));
    expect(DEFAULT_ACCESS_TOKEN_TTL).toBe('15m');
    expect(options.signOptions?.expiresIn).toBe('15m');

    const service = new JwtService(options);
    const payload = decode(service, service.sign({ sub: 1, authz_version: 1 }));
    expect(payload.exp).toBeDefined();
    expect((payload.exp as number) - payload.iat).toBe(900);
  });

  it('JWT_EXPIRES_IN vacío también cae al default seguro (nunca un token perpetuo)', () => {
    const options = buildJwtModuleOptions(
      configWith({ JWT_SECRET: SECRET, JWT_EXPIRES_IN: '' }),
    );
    const service = new JwtService(options);
    const payload = decode(service, service.sign({ sub: 1 }));
    expect((payload.exp as number) - payload.iat).toBe(900);
  });

  it('respeta JWT_EXPIRES_IN configurado', () => {
    const options = buildJwtModuleOptions(
      configWith({ JWT_SECRET: SECRET, JWT_EXPIRES_IN: '5m' }),
    );
    const service = new JwtService(options);
    const payload = decode(service, service.sign({ sub: 1 }));
    expect((payload.exp as number) - payload.iat).toBe(300);
  });

  it('ignora la variable inexistente JWT_EXPIRATION (causa del defecto original)', () => {
    const options = buildJwtModuleOptions(
      configWith({ JWT_SECRET: SECRET, JWT_EXPIRATION: '999d' }),
    );
    expect(options.signOptions?.expiresIn).toBe('15m');
  });

  it('el token es válido antes del límite y se rechaza al alcanzar exp', () => {
    const service = new JwtService(
      buildJwtModuleOptions(configWith({ JWT_SECRET: SECRET })),
    );
    const token = service.sign({ sub: 1 });
    const { iat, exp } = decode(service, token);

    expect(() => {
      service.verify(token, { clockTimestamp: (exp as number) - 1 });
    }).not.toThrow();
    expect(() => {
      service.verify(token, { clockTimestamp: exp as number });
    }).toThrow(/expired/i);
    expect(exp as number).toBe(iat + 900);
  });

  it('toma el secreto de JWT_SECRET', () => {
    const options = buildJwtModuleOptions(configWith({ JWT_SECRET: SECRET }));
    expect(options.secret).toBe(SECRET);
  });
});
