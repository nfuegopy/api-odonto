import { Test, TestingModule } from '@nestjs/testing';
import { PlatformAdminGuard } from 'src/identidad/guards/platform-admin.guard';
import { DepartamentoController } from './departamento.controller';
import { DepartamentoService } from './departamento.service';

describe('DepartamentoController', () => {
  let controller: DepartamentoController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [DepartamentoController],
      providers: [{ provide: DepartamentoService, useValue: {} }],
    })
      .overrideGuard(PlatformAdminGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<DepartamentoController>(DepartamentoController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
