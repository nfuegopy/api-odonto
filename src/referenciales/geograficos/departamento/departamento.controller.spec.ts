import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { DepartamentoController } from './departamento.controller';
import { DepartamentoService } from './departamento.service';

describe('DepartamentoController', () => {
  let controller: DepartamentoController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [DepartamentoController],
      providers: [
        { provide: DepartamentoService, useValue: {} },
        // ApiKeyGuard (UseGuards) se instancia con ConfigService.
        { provide: ConfigService, useValue: { get: jest.fn() } },
      ],
    }).compile();

    controller = module.get<DepartamentoController>(DepartamentoController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
