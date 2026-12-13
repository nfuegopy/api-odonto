import { Test, TestingModule } from '@nestjs/testing';
import { PlatformAdminGuard } from 'src/identidad/guards/platform-admin.guard';
import { PaisController } from './pais.controller';
import { PaisService } from './pais.service';

// El archivo contenía por error una copia del controlador (sin pruebas). Prueba real:
// el controlador delega en el servicio sin lógica propia.
describe('PaisController', () => {
  let controller: PaisController;
  const service = {
    findAll: jest.fn().mockResolvedValue([{ id: 1, nombre: 'Paraguay' }]),
    findOne: jest.fn().mockResolvedValue({ id: 1, nombre: 'Paraguay' }),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [PaisController],
      providers: [{ provide: PaisService, useValue: service }],
    })
      .overrideGuard(PlatformAdminGuard)
      .useValue({ canActivate: () => true })
      .compile();
    controller = module.get<PaisController>(PaisController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('findAll delega en el servicio con el filtro por nombre', async () => {
    await expect(controller.findAll('Par')).resolves.toEqual([
      { id: 1, nombre: 'Paraguay' },
    ]);
    expect(service.findAll).toHaveBeenCalledWith('Par');
  });

  it('findOne convierte el id de la ruta a número', async () => {
    await controller.findOne('1');
    expect(service.findOne).toHaveBeenCalledWith(1);
  });
});
