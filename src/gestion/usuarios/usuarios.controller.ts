/* eslint-disable prettier/prettier */

import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  UseGuards,
  Query,
} from '@nestjs/common';
import { UsuariosService } from './usuarios.service';
import { CreateUsuarioDto } from './dto/create-usuario.dto';
import { UpdateUsuarioDto } from './dto/update-usuario.dto';
import { Usuario } from './entities/usuario.entity';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { MenuRolGuard } from '../../common/guards/menu-rol.guard';
import { RequierePermiso } from '../../common/decorators/permiso.decorator';
import { PaginacionDto } from '../../common/dto/paginacion.dto';
import { PaginatedResult } from '../../common/interfaces/paginated-result.interface';

const PUBLIC_USUARIO_SCALAR_KEYS = [
  'id',
  'email',
  'email_normalized',
  'persona_id',
  'rol_id',
  'fecha_creacion',
  'account_status',
  'email_verified_at',
  'email_version',
  'authz_version',
  'activo',
  'es_temporal',
] as const;

const PUBLIC_ROL_KEYS = ['id', 'nombre', 'descripcion'] as const;

const PUBLIC_PERSONA_SCALAR_KEYS = [
  'id',
  'nombre',
  'apellido',
  'telefono',
  'direccion',
  'ciudad_id',
] as const;

const PUBLIC_DOCUMENTO_SCALAR_KEYS = [
  'id',
  'numero',
  'fecha_vencimiento',
  'persona_id',
  'tipo_documento_id',
] as const;

const PUBLIC_TIPO_DOCUMENTO_KEYS = ['id', 'nombre', 'codigo'] as const;

const PUBLIC_CIUDAD_SCALAR_KEYS = [
  'id',
  'nombre',
  'departamento_id',
  'codigo_aplicacion',
  'codigo_oficial',
] as const;

const PUBLIC_DEPARTAMENTO_SCALAR_KEYS = [
  'id',
  'nombre',
  'pais_id',
  'codigo_aplicacion',
  'codigo_oficial',
] as const;

const PUBLIC_PAIS_KEYS = [
  'id',
  'nombre',
  'codigo_iso',
  'codigo_aplicacion',
  'codigo_oficial',
] as const;

export type PublicUsuario = Partial<
  Pick<Usuario, (typeof PUBLIC_USUARIO_SCALAR_KEYS)[number]>
> & {
  persona?: Record<string, unknown> | null;
  rol?: Record<string, unknown> | null;
};

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function pickPublicKeys<K extends string>(
  source: Record<string, unknown>,
  allowedKeys: readonly K[],
): Partial<Record<K, unknown>> {
  const target: Partial<Record<K, unknown>> = {};
  for (const key of allowedKeys) {
    if (key in source && source[key] !== undefined) {
      target[key] = source[key];
    }
  }
  return target;
}

function projectPublicRol(rol: unknown): Record<string, unknown> | null {
  if (rol === null) return null;
  if (!isPlainRecord(rol)) return null;
  return pickPublicKeys(rol, PUBLIC_ROL_KEYS);
}

function projectPublicCiudad(ciudad: unknown): Record<string, unknown> | null {
  if (ciudad === null) return null;
  if (!isPlainRecord(ciudad)) return null;
  const projected: Record<string, unknown> = pickPublicKeys(
    ciudad,
    PUBLIC_CIUDAD_SCALAR_KEYS,
  );
  if ('departamento' in ciudad && ciudad.departamento !== undefined) {
    if (ciudad.departamento === null) {
      projected.departamento = null;
    } else if (isPlainRecord(ciudad.departamento)) {
      const depto: Record<string, unknown> = pickPublicKeys(
        ciudad.departamento,
        PUBLIC_DEPARTAMENTO_SCALAR_KEYS,
      );
      if (
        'pais' in ciudad.departamento &&
        ciudad.departamento.pais !== undefined
      ) {
        depto.pais =
          ciudad.departamento.pais === null
            ? null
            : isPlainRecord(ciudad.departamento.pais)
              ? pickPublicKeys(ciudad.departamento.pais, PUBLIC_PAIS_KEYS)
              : null;
      }
      projected.departamento = depto;
    }
  }
  return projected;
}

function projectPublicDocumento(doc: unknown): Record<string, unknown> | null {
  if (!isPlainRecord(doc)) return null;
  const projected: Record<string, unknown> = pickPublicKeys(
    doc,
    PUBLIC_DOCUMENTO_SCALAR_KEYS,
  );
  if ('tipoDocumento' in doc && doc.tipoDocumento !== undefined) {
    projected.tipoDocumento =
      doc.tipoDocumento === null
        ? null
        : isPlainRecord(doc.tipoDocumento)
          ? pickPublicKeys(doc.tipoDocumento, PUBLIC_TIPO_DOCUMENTO_KEYS)
          : null;
  }
  return projected;
}

function projectPublicPersona(
  persona: unknown,
): Record<string, unknown> | null {
  if (persona === null) return null;
  if (!isPlainRecord(persona)) return null;
  const projected: Record<string, unknown> = pickPublicKeys(
    persona,
    PUBLIC_PERSONA_SCALAR_KEYS,
  );
  if ('ciudad' in persona && persona.ciudad !== undefined) {
    projected.ciudad = projectPublicCiudad(persona.ciudad);
  }
  if ('documentos' in persona && persona.documentos !== undefined) {
    projected.documentos = Array.isArray(persona.documentos)
      ? persona.documentos
          .map((doc) => projectPublicDocumento(doc))
          .filter((doc): doc is Record<string, unknown> => doc !== null)
      : [];
  }
  return projected;
}

/**
 * Proyección explícita de campos públicos de Usuario para respuestas
 * administrativas. No muta la entidad recibida y descarta credenciales,
 * hashes, tokens y cualquier propiedad no autorizada.
 */
export function toPublicUsuario(usuario: Usuario): PublicUsuario {
  const source = (isPlainRecord(usuario) ? usuario : {}) as Record<
    string,
    unknown
  >;
  const projected: PublicUsuario = pickPublicKeys(
    source,
    PUBLIC_USUARIO_SCALAR_KEYS,
  ) as PublicUsuario;

  if ('persona' in source && source.persona !== undefined) {
    projected.persona = projectPublicPersona(source.persona);
  }
  if ('rol' in source && source.rol !== undefined) {
    projected.rol = projectPublicRol(source.rol);
  }

  return projected;
}

export function toPublicPaginatedUsuarios(
  result: PaginatedResult<Usuario>,
): PaginatedResult<PublicUsuario> {
  return {
    data: Array.isArray(result.data)
      ? result.data.map((usuario) => toPublicUsuario(usuario))
      : [],
    total: result.total,
    page: result.page,
    limit: result.limit,
    totalPages: result.totalPages,
  };
}

@Controller('usuarios')
@UseGuards(JwtAuthGuard, MenuRolGuard)
@RequierePermiso('/usuarios')
export class UsuariosController {
  constructor(private readonly usuariosService: UsuariosService) {}

  @Post()
  async create(
    @Body() createUsuarioDto: CreateUsuarioDto,
  ): Promise<PublicUsuario> {
    const usuario = await this.usuariosService.create(createUsuarioDto);
    return toPublicUsuario(usuario);
  }

  @Get()
  async findAll(
    @Query() paginacion: PaginacionDto,
  ): Promise<PaginatedResult<PublicUsuario>> {
    const result = await this.usuariosService.findAll(
      paginacion.page,
      paginacion.limit,
    );
    return toPublicPaginatedUsuarios(result);
  }

  @Get(':id')
  async findOne(@Param('id') id: string): Promise<PublicUsuario> {
    const usuario = await this.usuariosService.findOne(+id);
    return toPublicUsuario(usuario);
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() updateUsuarioDto: UpdateUsuarioDto,
  ): Promise<PublicUsuario> {
    const usuario = await this.usuariosService.update(+id, updateUsuarioDto);
    return toPublicUsuario(usuario);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.usuariosService.remove(+id);
  }
}
