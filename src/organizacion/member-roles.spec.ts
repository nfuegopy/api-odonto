import { HttpStatus, ParseEnumPipe, ValidationPipe } from '@nestjs/common';
import {
  GUARDS_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
} from '@nestjs/common/constants';
import { RequestMethod } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PlatformAdminGuard } from '../identidad/guards/platform-admin.guard';
import { PlatformClinicStaffController } from './clinic-invitations.controller';
import { INVITABLE_ROLE_CODES } from './clinic-invitations.service';
import { MemberRoleDto } from './dto/clinic-invitation.dto';
import { SECURITY_EVENT_TYPES } from '../identidad/security-events.service';

jest.mock('../common/guards/menu-rol.guard', () => ({
  MenuRolGuard: class {},
}));

describe('Multirrol — agregar/quitar roles de un miembro (plataforma)', () => {
  const proto = PlatformClinicStaffController.prototype as unknown as Record<
    string,
    object
  >;

  it('las rutas cuelgan del controlador protegido por JWT + platform_admin', () => {
    expect(
      Reflect.getMetadata(GUARDS_METADATA, PlatformClinicStaffController),
    ).toEqual([JwtAuthGuard, PlatformAdminGuard]);
    expect(Reflect.getMetadata(PATH_METADATA, proto.grantRole)).toBe(
      'members/:membershipId/roles',
    );
    expect(Reflect.getMetadata(METHOD_METADATA, proto.grantRole)).toBe(
      RequestMethod.POST,
    );
    expect(Reflect.getMetadata(PATH_METADATA, proto.revokeRole)).toBe(
      'members/:membershipId/roles/:roleCode/revoke',
    );
  });

  it('el DTO solo admite roles asignables (nunca staff_future)', async () => {
    const pipe = new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    });
    const body = (v: object) =>
      pipe.transform(v, { type: 'body', metatype: MemberRoleDto });
    await expect(body({ role_code: 'clinic_admin' })).resolves.toMatchObject({
      role_code: 'clinic_admin',
    });
    await expect(body({ role_code: 'staff_future' })).rejects.toBeDefined();
    await expect(
      body({ role_code: 'clinic_admin', clinic_id: 2 }),
    ).rejects.toBeDefined();
  });

  it('el rol de la URL se valida contra los roles asignables (400)', async () => {
    const pipe = new ParseEnumPipe<unknown>(
      INVITABLE_ROLE_CODES as unknown as Record<string, string>,
      {
        errorHttpStatusCode: HttpStatus.BAD_REQUEST,
      },
    );
    await expect(pipe.transform('dentist', { type: 'param' })).resolves.toBe(
      'dentist',
    );
    await expect(
      pipe.transform('platform_admin', { type: 'param' }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('los cambios de rol quedan en el catálogo de auditoría', () => {
    expect(SECURITY_EVENT_TYPES).toEqual(
      expect.arrayContaining([
        'membership.role_granted',
        'membership.role_revoked',
      ]),
    );
  });
});
