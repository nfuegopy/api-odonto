import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Pais } from './entities/pais.entity';
import { PaisService } from './pais.service';

describe('PaisService', () => {
  let service: PaisService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PaisService,
        { provide: getRepositoryToken(Pais), useValue: {} },
      ],
    }).compile();

    service = module.get<PaisService>(PaisService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
