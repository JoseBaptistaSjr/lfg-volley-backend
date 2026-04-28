import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { NotFoundException } from '@nestjs/common';
import { UsersService } from './users.service';
import { User } from '../../database/entities/user.entity';
import { IAuthUser } from '../../common/types/auth-user.interface';
import { UpdateUserDto } from './dto/update-user.dto';
import { PlayerLevel } from '../../common/types/enums/user.enums';

const makeAuthUser = (overrides: Partial<IAuthUser> = {}): IAuthUser => ({
  id: 'uuid-test-123',
  email: 'jogador@teste.com',
  name: 'Jogador Teste',
  avatar_url: null,
  ...overrides,
});

const makeUserEntity = (overrides: Partial<User> = {}): User => ({
  id: 'uuid-test-123',
  email: 'jogador@teste.com',
  name: 'Jogador Teste',
  avatar_url: null,
  city: null,
  self_level: null,
  positions: null,
  no_show_count: 0,
  created_at: new Date('2025-01-01'),
  updated_at: new Date('2025-01-01'),
  ...overrides,
});

describe('UsersService', () => {
  let service: UsersService;
  let userRepository: jest.Mocked<Repository<User>>;

  beforeEach(async () => {
    const mockRepository = {
      findOne: jest.fn(),
      create: jest.fn(),
      save: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        {
          provide: getRepositoryToken(User),
          useValue: mockRepository,
        },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
    userRepository = module.get(getRepositoryToken(User));
  });

  afterEach(() => jest.clearAllMocks());

  describe('findOrCreate', () => {
    it('deve retornar usuário existente sem criar novo registro', async () => {
      const existingUser = makeUserEntity();
      userRepository.findOne.mockResolvedValue(existingUser);

      const result = await service.findOrCreate(makeAuthUser());

      // eslint-disable-next-line @typescript-eslint/unbound-method
      expect(userRepository.findOne).toHaveBeenCalledWith({
        where: { id: 'uuid-test-123' },
      });
      // eslint-disable-next-line @typescript-eslint/unbound-method
      expect(userRepository.create).not.toHaveBeenCalled();
      // eslint-disable-next-line @typescript-eslint/unbound-method
      expect(userRepository.save).not.toHaveBeenCalled();
      expect(result.id).toBe('uuid-test-123');
      expect(result.email).toBe('jogador@teste.com');
    });

    it('deve criar novo registro no primeiro acesso', async () => {
      const newUser = makeUserEntity();
      userRepository.findOne.mockResolvedValue(null);
      userRepository.create.mockReturnValue(newUser);
      userRepository.save.mockResolvedValue(newUser);

      const result = await service.findOrCreate(makeAuthUser());

      // eslint-disable-next-line @typescript-eslint/unbound-method
      expect(userRepository.create).toHaveBeenCalledWith({
        id: 'uuid-test-123',
        email: 'jogador@teste.com',
        name: 'Jogador Teste',
        avatar_url: null,
      });
      // eslint-disable-next-line @typescript-eslint/unbound-method
      expect(userRepository.save).toHaveBeenCalled();
      expect(result.id).toBe('uuid-test-123');
    });
  });

  describe('getMe', () => {
    it('deve retornar dados do usuário existente', async () => {
      const user = makeUserEntity();
      userRepository.findOne.mockResolvedValue(user);

      const result = await service.getMe('uuid-test-123');

      expect(result.id).toBe('uuid-test-123');
      expect(result.email).toBe('jogador@teste.com');
    });

    it('deve lançar NotFoundException se usuário não existir', async () => {
      userRepository.findOne.mockResolvedValue(null);

      await expect(service.getMe('uuid-inexistente')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('updateMe', () => {
    it('deve atualizar e retornar o usuário com os novos dados', async () => {
      const user = makeUserEntity();
      const dto: UpdateUserDto = {
        name: 'Novo Nome',
        city: 'São Paulo',
        self_level: PlayerLevel.INTERMEDIATE,
        positions: ['setter' as never],
      };
      const updatedUser = makeUserEntity({ ...dto });
      userRepository.findOne.mockResolvedValue(user);
      userRepository.save.mockResolvedValue(updatedUser);

      const result = await service.updateMe('uuid-test-123', dto);

      // eslint-disable-next-line @typescript-eslint/unbound-method
      expect(userRepository.save).toHaveBeenCalled();
      expect(result.id).toBe('uuid-test-123');
    });

    it('deve lançar NotFoundException se usuário não existir', async () => {
      userRepository.findOne.mockResolvedValue(null);

      await expect(
        service.updateMe('uuid-inexistente', { name: 'Teste' }),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
