import { Test, TestingModule } from '@nestjs/testing';
import { PlatformAdminGuard } from '../../../identidad/guards/platform-admin.guard';
import { TiposDocumentoController } from './tipos-documento.controller';
import { TiposDocumentoService } from './tipos-documento.service';

describe('TiposDocumentoController', () => {
  let controller: TiposDocumentoController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [TiposDocumentoController],
      providers: [{ provide: TiposDocumentoService, useValue: {} }],
    })
      .overrideGuard(PlatformAdminGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<TiposDocumentoController>(TiposDocumentoController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
