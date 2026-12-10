import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { TipoDocumento } from './entities/tipos-documento.entity';
import { TiposDocumentoService } from './tipos-documento.service';

describe('TiposDocumentoService', () => {
  let service: TiposDocumentoService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TiposDocumentoService,
        { provide: getRepositoryToken(TipoDocumento), useValue: {} },
      ],
    }).compile();

    service = module.get<TiposDocumentoService>(TiposDocumentoService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
