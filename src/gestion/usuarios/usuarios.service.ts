import {
  Injectable,
  ConflictException,
  NotFoundException,
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, EntityManager } from 'typeorm';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { PaginatedResult } from '../../common/interfaces/paginated-result.interface';
import { CreateUsuarioDto } from './dto/create-usuario.dto';
import { Usuario } from './entities/usuario.entity';
import { PersonasService } from '../personas/personas.service';
import { PersonaDocumento } from '../persona-documentos/entities/persona-documento.entity';
import { UpdateUsuarioDto } from './dto/update-usuario.dto';
import { NotificationsService } from '../../common/notifications/notifications.service';
import { RefreshToken } from '../../auth/entities/refresh-token.entity';
import { PasswordResetToken } from '../../auth/entities/password-reset-token.entity';

export function normalizeAccountEmail(value: string): string {
  if (typeof value !== 'string')
    throw new BadRequestException('Correo invalido.');
  if (!/^[\x20-\x7e]+$/.test(value))
    throw new BadRequestException('Correo invalido.');
  const email = value.trim().toLowerCase();
  if (
    email.length > 255 ||
    !/^[\x21-\x7e]+$/.test(email) ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    throw new BadRequestException('Correo invalido.');
  }
  return email;
}

@Injectable()
export class UsuariosService {
  constructor(
    @InjectRepository(Usuario)
    private readonly usuarioRepository: Repository<Usuario>,
    @InjectRepository(PersonaDocumento)
    private readonly documentoRepository: Repository<PersonaDocumento>,
    private readonly personasService: PersonasService,
    private readonly notificationsService: NotificationsService,
  ) {}

  private duplicate(error: unknown): never {
    // The unique database constraint also handles concurrent normalized inserts.
    if (
      (error as { code?: string })?.code === 'ER_DUP_ENTRY' ||
      (error as { driverError?: { code?: string } })?.driverError?.code ===
        'ER_DUP_ENTRY'
    ) {
      throw new ConflictException('Correo ya registrado.');
    }
    throw error;
  }

  async create(
    dto: CreateUsuarioDto & { es_temporal?: boolean },
  ): Promise<Usuario> {
    const email = normalizeAccountEmail(dto.email);
    if (await this.usuarioRepository.findOneBy({ email_normalized: email })) {
      throw new ConflictException('Correo ya registrado.');
    }
    let persona;
    if (dto.persona_id) {
      persona = await this.personasService.findOne(dto.persona_id);
    } else if (dto.persona) {
      const document = dto.persona.documentos?.[0];
      const existing = document
        ? await this.documentoRepository.findOne({
            where: {
              tipo_documento_id: document.tipo_documento_id,
              numero: document.numero,
            },
            relations: ['persona'],
          })
        : null;
      persona =
        existing?.persona ?? (await this.personasService.create(dto.persona));
    } else {
      throw new BadRequestException('Debe proporcionar persona_id o persona.');
    }
    const usuario = this.usuarioRepository.create({
      email,
      email_normalized: email,
      password: dto.password,
      persona_id: persona.id,
      // Privileges/activation are never provisioned by this legacy creation path.
      rol_id: null,
      account_status: 'pending_email',
      activo: false,
      email_verified_at: null,
      email_version: 1,
      authz_version: 1,
      es_temporal: dto.es_temporal === true,
    });
    try {
      // No welcome-email API accepts a plaintext password safely. Do not call it.
      return await this.usuarioRepository.save(usuario);
    } catch (error) {
      return this.duplicate(error);
    }
  }

  async findAll(page = 1, limit = 20): Promise<PaginatedResult<Usuario>> {
    const [data, total] = await this.usuarioRepository.findAndCount({
      skip: (page - 1) * limit,
      take: limit,
    });
    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findOne(id: number): Promise<Usuario> {
    const user = await this.usuarioRepository.findOneBy({ id });
    if (!user) throw new NotFoundException('Usuario no encontrado.');
    return user;
  }

  /** All credential writers and issuers lock the same user FIRST. */
  async withLockedUser<T>(
    id: number,
    work: (user: Usuario, manager: EntityManager) => Promise<T>,
  ): Promise<T> {
    return this.usuarioRepository.manager.transaction(async (manager) => {
      const repo = manager.getRepository(Usuario);
      const user = await repo.findOne({
        where: { id },
        loadEagerRelations: false,
        lock: { mode: 'pessimistic_write' },
      });
      if (!user) throw new NotFoundException('Usuario no encontrado.');
      return work(user, manager);
    });
  }

  private async revokeCredentials(
    id: number,
    manager: EntityManager,
  ): Promise<void> {
    await manager
      .getRepository(RefreshToken)
      .update({ usuario_id: id, revocado: false }, { revocado: true });
    await manager
      .getRepository(PasswordResetToken)
      .update({ usuario_id: id, usado: false }, { usado: true });
  }

  async update(id: number, dto: UpdateUsuarioDto): Promise<Usuario> {
    const allowed = new Set(['email', 'password', 'persona_id']);
    if (Object.keys(dto).some((key) => !allowed.has(key))) {
      throw new BadRequestException(
        'Cambio de estado, permisos o persona anidada no habilitado en esta ruta.',
      );
    }
    const email =
      dto.email === undefined ? undefined : normalizeAccountEmail(dto.email);
    const hash =
      dto.password === undefined
        ? undefined
        : await bcrypt.hash(dto.password, 10);
    try {
      return await this.withLockedUser(id, async (user, manager) => {
        const repo = manager.getRepository(Usuario);
        const emailChanged =
          email !== undefined && email !== user.email_normalized;
        if (emailChanged) {
          const duplicate = await repo.findOneBy({ email_normalized: email });
          if (duplicate && duplicate.id !== id)
            throw new ConflictException('Correo ya registrado.');
          user.email = email!;
          user.email_normalized = email!;
          user.email_version += 1;
          user.email_verified_at = null;
          // Never lift a suspended/disabled account through an email change.
          if (user.account_status === 'active')
            user.account_status = 'pending_email';
          user.activo = false;
        }
        if (dto.persona_id !== undefined) user.persona_id = dto.persona_id;
        if (hash !== undefined) {
          await this.updatePassword(id, hash, manager);
          user.password = hash;
          user.authz_version += 1;
        } else if (emailChanged) {
          user.authz_version += 1;
          await this.revokeCredentials(id, manager);
        }
        if (emailChanged || dto.persona_id !== undefined)
          await repo.update(id, {
            ...(emailChanged
              ? {
                  email: user.email,
                  email_normalized: user.email_normalized,
                  email_version: user.email_version,
                  email_verified_at: null,
                  account_status: user.account_status,
                  activo: false,
                }
              : {}),
            ...(dto.persona_id !== undefined
              ? { persona_id: dto.persona_id }
              : {}),
            ...(emailChanged && hash === undefined
              ? { authz_version: () => 'authz_version + 1' }
              : {}),
          });
        return (await repo.findOne({ where: { id } }))!;
      });
    } catch (error) {
      return this.duplicate(error);
    }
  }

  async remove(id: number) {
    const user = await this.findOne(id);
    await this.usuarioRepository.remove(user);
    return { message: 'Usuario eliminado.' };
  }

  /** With an external manager, the caller already holds the user row lock. */
  async updatePassword(
    id: number,
    hashedPassword: string,
    manager?: EntityManager,
  ): Promise<void> {
    const write = async (tx: EntityManager) => {
      const result = await tx.getRepository(Usuario).update(id, {
        password: hashedPassword,
        authz_version: () => 'authz_version + 1',
      });
      if (result.affected !== 1)
        throw new NotFoundException('Usuario no encontrado.');
      await this.revokeCredentials(id, tx);
    };
    if (manager) return write(manager);
    return this.withLockedUser(id, async (_user, tx) => write(tx));
  }

  async findByEmail(email: string): Promise<Usuario | undefined> {
    let normalized: string;
    try {
      normalized = normalizeAccountEmail(email);
    } catch {
      return undefined;
    }
    return (
      (await this.usuarioRepository.findOne({
        where: { email_normalized: normalized },
        relations: ['persona', 'rol'],
      })) ?? undefined
    );
  }

  async findOrCreateGoogleUser(_data: {
    email: string;
    nombre: string;
    apellido: string;
  }): Promise<Usuario> {
    throw new ServiceUnavailableException('Google OAuth no disponible.');
  }

  async findOrCreateByEmail(
    email: string,
    datosPersona?: any,
  ): Promise<Usuario> {
    const existing = await this.findByEmail(email);
    if (existing) return existing;
    return this.create({
      email,
      password: crypto.randomBytes(32).toString('hex'),
      persona: datosPersona,
      es_temporal: true,
    });
  }
}
