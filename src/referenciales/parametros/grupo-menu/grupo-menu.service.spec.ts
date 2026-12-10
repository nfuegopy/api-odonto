import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { GrupoMenu } from './entities/grupo-menu.entity';
import { GrupoMenuService } from './grupo-menu.service';

describe('GrupoMenuService', () => {
  let service: GrupoMenuService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GrupoMenuService,
        { provide: getRepositoryToken(GrupoMenu), useValue: {} },
      ],
    }).compile();

    service = module.get<GrupoMenuService>(GrupoMenuService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
