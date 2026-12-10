import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { MenuRol } from './entities/menu-rol.entity';
import { Menu } from '../menu/entities/menu.entity';
import { Role } from '../roles/entities/role.entity';
import { MenuRolService } from './menu-rol.service';

describe('MenuRolService', () => {
  let service: MenuRolService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MenuRolService,
        { provide: getRepositoryToken(MenuRol), useValue: {} },
        { provide: getRepositoryToken(Menu), useValue: {} },
        { provide: getRepositoryToken(Role), useValue: {} },
      ],
    }).compile();

    service = module.get<MenuRolService>(MenuRolService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
