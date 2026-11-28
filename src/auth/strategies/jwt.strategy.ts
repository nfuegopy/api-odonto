/* eslint-disable prettier/prettier */
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { UsuariosService } from '../../gestion/usuarios/usuarios.service';
import type { Usuario } from '../../gestion/usuarios/entities/usuario.entity';
import { isAccountEnabled } from '../auth.service';

export interface AccessTokenPayload {
  sub: number;
  email: string;
  authz_version: number;
}

const INVALID_TOKEN_MESSAGE = 'Token inválido.';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    private readonly usuariosService: UsuariosService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.getOrThrow<string>('JWT_SECRET'),
    });
  }

  /**
   * No confía solo en el JWT: recarga el usuario en cada request, exige cuenta
   * activa y verificada, y compara authz_version (JWT sin claim = rechazo).
   */
  async validate(payload: Partial<AccessTokenPayload> | null | undefined) {
    if (
      !payload ||
      !Number.isInteger(payload.sub) ||
      !Number.isInteger(payload.authz_version)
    ) {
      throw new UnauthorizedException(INVALID_TOKEN_MESSAGE);
    }

    let usuario: Usuario;
    try {
      usuario = await this.usuariosService.findOne(payload.sub as number);
    } catch {
      throw new UnauthorizedException(INVALID_TOKEN_MESSAGE);
    }

    if (
      !isAccountEnabled(usuario) ||
      usuario.authz_version !== payload.authz_version
    ) {
      throw new UnauthorizedException(INVALID_TOKEN_MESSAGE);
    }

    // Este objeto se inyecta como request.user en cada request autenticado
    return {
      id: usuario.id,
      email: usuario.email,
      rol: usuario.rol, // { id, nombre, descripcion } | null — necesario para MenuRolGuard
    };
  }
}
