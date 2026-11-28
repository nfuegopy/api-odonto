/* eslint-disable prettier/prettier */

import {
  Injectable,
  BadRequestException,
  Logger,
  UnauthorizedException,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, MoreThan, EntityManager } from 'typeorm';
import { UsuariosService } from '../gestion/usuarios/usuarios.service';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { JwtService } from '@nestjs/jwt';
import { Usuario } from '../gestion/usuarios/entities/usuario.entity';
import {
  PASSWORD_RESET_TOKEN_DIGEST_PREFIX,
  PasswordResetToken,
} from './entities/password-reset-token.entity';
import {
  REFRESH_TOKEN_DIGEST_PREFIX,
  RefreshToken,
} from './entities/refresh-token.entity';
import { NotificationsService } from '../common/notifications/notifications.service';

type ValidatedUser = Omit<Usuario, 'password' | 'hashPassword'>;

type AccountStateFields = Pick<Usuario, 'account_status' | 'email_verified_at'>;

/** Bytes de entropía CSPRNG de los tokens opacos emitidos. */
export const OPAQUE_TOKEN_BYTES = 32 as const;

const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 días
const RESET_TTL_MS = 60 * 60 * 1000; // 1 hora

const REFRESH_INVALID_MESSAGE = 'Refresh token inválido o expirado.';
const RESET_INVALID_MESSAGE = 'El código de recuperación es inválido o expiró.';
const ACCOUNT_UNAVAILABLE_MESSAGE = 'No autorizado.';

/**
 * Única regla de habilitación (OD-006): `account_status = 'active'` Y correo
 * verificado. `activo` (proyección legacy) y el rol global no deciden acceso.
 */
export function isAccountEnabled(
  usuario: Partial<AccountStateFields> | null | undefined,
): boolean {
  return (
    !!usuario &&
    usuario.account_status === 'active' &&
    usuario.email_verified_at !== null &&
    usuario.email_verified_at !== undefined
  );
}

/**
 * Digest con separación de propósito: SHA-256(UTF-8 `prefix + token`) → Buffer(32).
 * Contrato compartido con las entidades A2 de AGY.
 */
export function digestOpaqueToken(
  prefix:
    | typeof REFRESH_TOKEN_DIGEST_PREFIX
    | typeof PASSWORD_RESET_TOKEN_DIGEST_PREFIX,
  token: string,
): Buffer {
  return crypto
    .createHash('sha256')
    .update(prefix + token, 'utf8')
    .digest();
}

function generateOpaqueToken(): string {
  return crypto.randomBytes(OPAQUE_TOKEN_BYTES).toString('base64url');
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly usuariosService: UsuariosService,
    private readonly jwtService: JwtService,
    private readonly notificationsService: NotificationsService,
    @InjectRepository(PasswordResetToken)
    private readonly tokenRepository: Repository<PasswordResetToken>,
    @InjectRepository(RefreshToken)
    private readonly refreshRepository: Repository<RefreshToken>,
  ) {}

  /**
   * Devuelve null (401 genérico en el controlador) tanto para credenciales
   * inválidas como para cuentas no habilitadas: sin enumeración de estados.
   */
  async validateUser(
    email: string,
    pass: string,
  ): Promise<ValidatedUser | null> {
    const user = await this.usuariosService.findByEmail(email);
    if (user && (await bcrypt.compare(pass, user.password))) {
      if (!isAccountEnabled(user)) {
        return null;
      }
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { password, ...result } = user;
      return result as ValidatedUser;
    }
    return null;
  }

  async login(user: ValidatedUser) {
    if (!isAccountEnabled(user))
      throw new UnauthorizedException(ACCOUNT_UNAVAILABLE_MESSAGE);
    return this.usuariosService
      .withLockedUser(user.id, async (current, manager) => {
        // A password/email change between credential validation and issuance wins.
        if (
          !isAccountEnabled(current) ||
          current.authz_version !== user.authz_version
        ) {
          throw new UnauthorizedException(ACCOUNT_UNAVAILABLE_MESSAGE);
        }
        const hydrated = await manager
          .getRepository(Usuario)
          .findOneOrFail({
            where: { id: current.id },
            relations: ['persona', 'rol'],
          });
        return {
          access_token: this.jwtService.sign(this.buildJwtPayload(hydrated)),
          refresh_token: await this.generarRefreshToken(
            current.id,
            manager.getRepository(RefreshToken),
          ),
          user: {
            id: hydrated.id,
            email: hydrated.email,
            nombre: hydrated.persona.nombre,
            apellido: hydrated.persona.apellido,
            rol: hydrated.rol,
          },
        };
      })
      .catch((error) => {
        if (error instanceof NotFoundException)
          throw new UnauthorizedException(ACCOUNT_UNAVAILABLE_MESSAGE);
        throw error;
      });
  }

  private buildJwtPayload(user: ValidatedUser) {
    return {
      sub: user.id,
      email: user.email,
      rol: user.rol,
      nombre: user.persona.nombre,
      apellido: user.persona.apellido,
      authz_version: user.authz_version,
    };
  }

  /** Persiste solo el digest; el texto plano se devuelve únicamente al emisor. */
  private async generarRefreshToken(
    usuarioId: number,
    repository: Repository<RefreshToken>,
  ): Promise<string> {
    const token = generateOpaqueToken();
    await repository.save({
      usuario_id: usuarioId,
      token_hash: digestOpaqueToken(REFRESH_TOKEN_DIGEST_PREFIX, token),
      expira_en: new Date(Date.now() + REFRESH_TTL_MS),
    });
    return token;
  }

  async refresh(
    token: string,
  ): Promise<{ access_token: string; refresh_token: string }> {
    const tokenHash = digestOpaqueToken(REFRESH_TOKEN_DIGEST_PREFIX, token);
    // Discovery is not authority: expiry/revocation are rechecked after user lock.
    const record = await this.refreshRepository.findOne({
      where: {
        token_hash: tokenHash,
        revocado: false,
        expira_en: MoreThan(new Date()),
      },
    });
    if (!record) throw new UnauthorizedException(REFRESH_INVALID_MESSAGE);
    return this.usuariosService
      .withLockedUser(record.usuario_id, async (user, manager) => {
        if (!isAccountEnabled(user))
          throw new UnauthorizedException(REFRESH_INVALID_MESSAGE);
        const repository = manager.getRepository(RefreshToken);
        const consumed = await repository.update(
          {
            id: record.id,
            usuario_id: user.id,
            token_hash: tokenHash,
            revocado: false,
            expira_en: MoreThan(new Date()),
          },
          { revocado: true },
        );
        if (consumed.affected !== 1)
          throw new UnauthorizedException(REFRESH_INVALID_MESSAGE);
        const hydrated = await manager
          .getRepository(Usuario)
          .findOneOrFail({
            where: { id: user.id },
            relations: ['persona', 'rol'],
          });
        return {
          access_token: this.jwtService.sign(this.buildJwtPayload(hydrated)),
          refresh_token: await this.generarRefreshToken(user.id, repository),
        };
      })
      .catch((error) => {
        if (error instanceof NotFoundException)
          throw new UnauthorizedException(REFRESH_INVALID_MESSAGE);
        throw error;
      });
  }

  async logout(token: string): Promise<void> {
    await this.refreshRepository.update(
      {
        token_hash: digestOpaqueToken(REFRESH_TOKEN_DIGEST_PREFIX, token),
        revocado: false,
      },
      { revocado: true },
    );
  }

  // Genera token y envía email. Siempre responde OK (no revela si el email existe).
  async forgotPassword(email: string): Promise<void> {
    const usuario = await this.usuariosService.findByEmail(email);
    if (!usuario || !isAccountEnabled(usuario)) return;

    const delivery = await this.usuariosService.withLockedUser(
      usuario.id,
      async (current, manager) => {
        if (
          !isAccountEnabled(current) ||
          current.email_version !== usuario.email_version ||
          current.authz_version !== usuario.authz_version
        )
          return null;
        const repository = manager.getRepository(PasswordResetToken);
        await repository.delete({ usuario_id: current.id, usado: false });
        const token = generateOpaqueToken();
        await repository.save({
          usuario_id: current.id,
          token_hash: digestOpaqueToken(
            PASSWORD_RESET_TOKEN_DIGEST_PREFIX,
            token,
          ),
          expira_en: new Date(Date.now() + RESET_TTL_MS),
        });
        const hydrated = await manager
          .getRepository(Usuario)
          .findOneOrFail({ where: { id: current.id }, relations: ['persona'] });
        return {
          email: hydrated.email,
          nombre: hydrated.persona.nombre,
          token,
        };
      },
    );
    // Delivery occurs only after commit, never while holding a database lock.
    if (delivery)
      this.notificationsService
        .sendResetPasswordEmail(delivery.email, delivery.nombre, delivery.token)
        .catch(() =>
          this.logger.error('Error enviando recuperacion de acceso.'),
        );
  }

  async resetPassword(token: string, nuevaPassword: string): Promise<void> {
    const tokenHash = digestOpaqueToken(
      PASSWORD_RESET_TOKEN_DIGEST_PREFIX,
      token,
    );
    const record = await this.tokenRepository.findOne({
      where: {
        token_hash: tokenHash,
        usado: false,
        expira_en: MoreThan(new Date()),
      },
    });
    if (!record) throw new BadRequestException(RESET_INVALID_MESSAGE);
    const hash = await bcrypt.hash(nuevaPassword, 10);
    await this.usuariosService
      .withLockedUser(record.usuario_id, async (user, manager) => {
        if (!isAccountEnabled(user))
          throw new BadRequestException(RESET_INVALID_MESSAGE);
        const consumed = await manager.getRepository(PasswordResetToken).update(
          {
            id: record.id,
            usuario_id: user.id,
            token_hash: tokenHash,
            usado: false,
            expira_en: MoreThan(new Date()),
          },
          { usado: true },
        );
        if (consumed.affected !== 1)
          throw new BadRequestException(RESET_INVALID_MESSAGE);
        // Consuming the reset, changing the password, versioning and revocation commit together.
        await this.usuariosService.updatePassword(user.id, hash, manager);
      })
      .catch((error) => {
        if (error instanceof NotFoundException)
          throw new BadRequestException(RESET_INVALID_MESSAGE);
        throw error;
      });
  }

  async cambiarPassword(
    usuarioId: number,
    passwordActual: string,
    nuevaPassword: string,
  ): Promise<void> {
    await this.usuariosService.withLockedUser(
      usuarioId,
      async (user, manager) => {
        if (
          !isAccountEnabled(user) ||
          !(await bcrypt.compare(passwordActual, user.password))
        ) {
          throw new UnauthorizedException('Credenciales invalidas.');
        }
        const hash = await bcrypt.hash(nuevaPassword, 10);
        await this.usuariosService.updatePassword(usuarioId, hash, manager);
      },
    );
  }
}
