/* eslint-disable prettier/prettier */

import {
  Controller,
  Post,
  Get,
  Body,
  UnauthorizedException,
  ServiceUnavailableException,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { toPublicUsuario } from '../gestion/usuarios/usuarios.controller';
import { UsuariosService } from '../gestion/usuarios/usuarios.service';
import { LoginDto } from './dto/login.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { CambiarPasswordDto } from './dto/cambiar-password.dto';
import {
  ActivateAccountDto,
  ConfirmEmailDto,
  RegisterDto,
  ResendVerificationDto,
} from './dto/register.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RejectPrivilegeFieldsGuard } from './guards/reject-privilege-fields.guard';
import { PublicRegistrationGuard } from './guards/public-registration.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { EmailVerificationService } from '../identidad/email-verification.service';
import { PlatformRolesService } from '../identidad/platform-roles.service';
import {
  ClinicAccessService,
  ClinicSchemaMissingError,
  type ActiveClinicMembership,
} from '../organizacion/clinic-access.service';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly usuariosService: UsuariosService,
    private readonly configService: ConfigService,
    private readonly emailVerificationService: EmailVerificationService,
    private readonly platformRolesService: PlatformRolesService,
    private readonly clinicAccess: ClinicAccessService,
  ) {}

  // Sin esquema clínico (dev sin migraciones 05–07): sin membresías (lado seguro).
  private async memberships(userId: number): Promise<ActiveClinicMembership[]> {
    try {
      return await this.clinicAccess.activeMemberships(userId);
    } catch (error) {
      if (error instanceof ClinicSchemaMissingError) return [];
      throw error;
    }
  }

  // Login — público con rate limit estricto (5 intentos / minuto)
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  async login(@Body() loginDto: LoginDto) {
    const user = await this.authService.validateUser(
      loginDto.email,
      loginDto.password,
    );
    if (!user) throw new UnauthorizedException('Credenciales inválidas');
    return this.authService.login(user);
  }

  // OD-006-B (V1-5) — Registro público: 202 uniforme, sin sesión, rol ni membresía.
  // CERRADO por defecto (404) hasta ratificar B8: ver PublicRegistrationGuard.
  // El alta administrativa heredada sigue en POST /usuarios.
  @Post('register')
  @HttpCode(HttpStatus.ACCEPTED)
  @UseGuards(PublicRegistrationGuard, RejectPrivilegeFieldsGuard)
  @Throttle({ default: { limit: 5, ttl: 60 * 60 * 1000 } })
  async register(@Body() dto: RegisterDto) {
    await this.emailVerificationService.register({
      email: dto.email,
      password: dto.password,
      nombre: dto.nombre,
      apellido: dto.apellido,
    });
    return {
      code: 'REGISTRATION_RECEIVED',
      message:
        'Si los datos son válidos, recibirás un correo para confirmar tu cuenta.',
    };
  }

  // Reenvío anónimo: 202 idéntico exista o no la cuenta.
  @Post('email-verification/resend')
  @HttpCode(HttpStatus.ACCEPTED)
  @UseGuards(PublicRegistrationGuard)
  @Throttle({ default: { limit: 20, ttl: 60 * 60 * 1000 } })
  async resendVerification(@Body() dto: ResendVerificationDto) {
    await this.emailVerificationService.resend(dto.email);
    return {
      code: 'VERIFICATION_REQUEST_RECEIVED',
      message:
        'Si corresponde, recibirás un nuevo correo de verificación en unos minutos.',
    };
  }

  // Confirmación por POST explícito (un GET del enlace nunca consume el token).
  // Parte del registro público: cerrada junto con él. Las cuentas creadas por un
  // flujo administrativo se activan SOLO por /auth/account/activate (con contraseña).
  @Post('email-verification/confirm')
  @HttpCode(HttpStatus.OK)
  @UseGuards(PublicRegistrationGuard)
  @Throttle({ default: { limit: 10, ttl: 60 * 1000 } })
  async confirmEmail(@Body() dto: ConfirmEmailDto) {
    await this.emailVerificationService.confirm(dto.token);
    return {
      code: 'EMAIL_VERIFIED',
      message: 'Correo confirmado. Ya podés iniciar sesión.',
    };
  }

  // V1-2a — Activación de cuenta pendiente: verifica el correo y define la contraseña.
  // Sin sesión automática, sin roles ni membresías. Rechazo genérico 400.
  @Post('account/activate')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60 * 1000 } })
  async activateAccount(@Body() dto: ActivateAccountDto) {
    await this.emailVerificationService.activate(dto.token, dto.password);
    return {
      code: 'ACCOUNT_ACTIVATED',
      message: 'Cuenta activada. Ya podés iniciar sesión con tu contraseña.',
    };
  }

  // Perfil del usuario autenticado con campos y relaciones permitidos.
  @Get('me')
  @UseGuards(JwtAuthGuard)
  async me(@CurrentUser() user: { id: number }) {
    const usuario = await this.usuariosService.findOne(user.id);
    const { id, email, persona_id, rol_id, fecha_creacion, activo, es_temporal, persona, rol } =
      toPublicUsuario(usuario);
    // V1-7a (aditivo): roles de plataforma ACTIVOS leídos de la base. Solo informa a
    // la interfaz; /platform/* revalida con PlatformAdminGuard en cada petición.
    const platform_roles = await this.platformRolesService.activeCodes(user.id);
    // V1-6 (aditivo): membresías activas propias. Solo informa; las rutas clínicas
    // revalidan con ClinicContextGuard en cada petición.
    const memberships = await this.memberships(user.id);
    return { id, email, persona_id, rol_id, fecha_creacion, activo, es_temporal, persona, rol, platform_roles, memberships };
  }

  // V1-6 (B3) — Membresías ACTIVAS del usuario autenticado: clínica activa, membresía
  // activa y al menos un rol activo, con sus permisos efectivos. Nunca de terceros;
  // platform_admin no agrega clínicas.
  @Get('memberships')
  @UseGuards(JwtAuthGuard)
  async listMemberships(@CurrentUser() user: { id: number }) {
    return this.memberships(user.id);
  }

  // Refresh token — rota el token (invalida el anterior, emite uno nuevo)
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(@Body('refresh_token') token: string) {
    if (!token) throw new UnauthorizedException('refresh_token requerido');
    return this.authService.refresh(token);
  }

  // Logout — revoca el refresh token
  @Post('logout')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async logout(@Body('refresh_token') token: string) {
    if (token) await this.authService.logout(token);
    return { message: 'Sesión cerrada correctamente.' };
  }

  // Forgot password — público
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    await this.authService.forgotPassword(dto.email);
    return {
      message: 'Si el correo existe, recibirás un código de recuperación.',
    };
  }

  // Reset password — público, usa token del email
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  async resetPassword(@Body() dto: ResetPasswordDto) {
    await this.authService.resetPassword(dto.token, dto.nueva_password);
    return { message: 'Contraseña actualizada correctamente.' };
  }

  // Cambiar propia contraseña — requiere JWT
  @Post('cambiar-password')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async cambiarPassword(
    @CurrentUser() user: { id: number },
    @Body() dto: CambiarPasswordDto,
  ) {
    await this.authService.cambiarPassword(
      user.id,
      dto.password_actual,
      dto.nueva_password,
    );
    return { message: 'Contraseña actualizada correctamente.' };
  }

  // No Passport guard: disabled before any external authentication/provisioning.
  @Get('google')
  async googleAuth(): Promise<never> {
    throw new ServiceUnavailableException('Google OAuth no disponible.');
  }

  @Get('google/callback')
  async googleCallback(): Promise<never> {
    throw new ServiceUnavailableException('Google OAuth no disponible.');
  }
}
