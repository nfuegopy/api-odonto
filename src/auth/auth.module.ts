/* eslint-disable prettier/prettier */
import { Module } from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { PassportModule } from '@nestjs/passport';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { UsuariosModule } from 'src/gestion/usuarios/usuarios.module';
import { JwtStrategy } from './strategies/jwt.strategy';
import { PasswordResetToken } from './entities/password-reset-token.entity';
import { RefreshToken } from './entities/refresh-token.entity';
import { TokenCleanupService } from './token-cleanup.service';
import { buildJwtModuleOptions } from './jwt-module.options';
import { Usuario } from '../gestion/usuarios/entities/usuario.entity';
import { EmailVerificationToken } from '../identidad/entities/email-verification-token.entity';
import { EmailVerificationService } from '../identidad/email-verification.service';
import { PlatformRolesService } from '../identidad/platform-roles.service';
import { PlatformRole } from '../identidad/entities/platform-role.entity';
import { UserPlatformRole } from '../identidad/entities/user-platform-role.entity';
import { ClinicAccessService } from '../organizacion/clinic-access.service';

@Module({
  imports: [
    UsuariosModule,
    TypeOrmModule.forFeature([
      PasswordResetToken,
      RefreshToken,
      Usuario,
      EmailVerificationToken,
      // V1-7a: roles de plataforma activos para GET /auth/me.
      PlatformRole,
      UserPlatformRole,
    ]),
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      // Sin expiración el access token sería perpetuo: default seguro de 15 min.
      useFactory: (configService: ConfigService) =>
        buildJwtModuleOptions(configService),
    }),
  ],
  controllers: [AuthController],
  // GoogleStrategy no se registra: OAuth deshabilitado (503) hasta un flujo seguro.
  providers: [
    AuthService,
    JwtStrategy,
    TokenCleanupService,
    EmailVerificationService,
    PlatformRolesService,
    // V1-6: membresías activas para GET /auth/memberships y /auth/me (sin estado).
    ClinicAccessService,
  ],
  exports: [JwtStrategy],
})
export class AuthModule {}
