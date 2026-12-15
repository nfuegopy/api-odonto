import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Persona } from './entities/persona.entity';
import { PersonaDocumento } from '../persona-documentos/entities/persona-documento.entity';
import { DataSource } from 'typeorm';
import { PersonasService } from './personas.service';

describe('PersonasService', () => {
  let service: PersonasService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PersonasService,
        { provide: getRepositoryToken(Persona), useValue: {} },
        { provide: getRepositoryToken(PersonaDocumento), useValue: {} },
        { provide: DataSource, useValue: {} },
      ],
    }).compile();

    service = module.get<PersonasService>(PersonasService);
  });

  it('guarda el id seleccionado sin reescribir la relación anterior', async () => {
    const repo = {
      findOne: jest.fn().mockResolvedValue({ id: 7, ciudad_id: 1 }),
      update: jest.fn(),
    };
    const runner = {
      manager: {
        getRepository: () => repo,
        query: jest.fn().mockResolvedValue([{ id: 2 }]),
      },
      connect: jest.fn(),
      startTransaction: jest.fn(),
      commitTransaction: jest.fn(),
      rollbackTransaction: jest.fn(),
      release: jest.fn(),
    };
    const instance = new PersonasService(
      {} as never,
      {} as never,
      { createQueryRunner: () => runner } as unknown as DataSource,
    );
    jest
      .spyOn(instance, 'findOne')
      .mockResolvedValue({ id: 7, ciudad_id: 2 } as Persona);
    await instance.update(7, { ciudad_id: 2, departamento_id: 3 });
    expect(repo.update).toHaveBeenCalledWith({ id: 7 }, { ciudad_id: 2 });
    expect(runner.commitTransaction).toHaveBeenCalled();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
