import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service';
import { User } from '../../database/entities/user.entity';
import { IAuthUser } from '../../common/types/auth-user.interface';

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

describe('AuthService', () => {
  let service: AuthService;
  let userRepository: jest.Mocked<Repository<User>>;

  beforeEach(async () => {
    const mockRepository = {
      findOne: jest.fn(),
      create: jest.fn(),
      save: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: getRepositoryToken(User),
          useValue: mockRepository,
        },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    userRepository = module.get(getRepositoryToken(User));
  });

  afterEach(() => jest.clearAllMocks());

  describe('validateAndUpsertUser', () => {
    it('deve retornar dados do usuário existente sem criar novo registro', async () => {
      const existingUser = makeUserEntity();
      userRepository.findOne.mockResolvedValue(existingUser);

      const result = await service.validateAndUpsertUser(makeAuthUser());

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

    it('deve criar novo registro no primeiro login', async () => {
      const newUser = makeUserEntity();
      userRepository.findOne.mockResolvedValue(null);
      userRepository.create.mockReturnValue(newUser);
      userRepository.save.mockResolvedValue(newUser);

      const result = await service.validateAndUpsertUser(makeAuthUser());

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
    it('deve retornar dados do usuário autenticado', async () => {
      const user = makeUserEntity();
      userRepository.findOne.mockResolvedValue(user);

      const result = await service.getMe('uuid-test-123');

      expect(result.id).toBe('uuid-test-123');
      expect(result.email).toBe('jogador@teste.com');
    });

    it('deve lançar UnauthorizedException se usuário não existir no banco', async () => {
      userRepository.findOne.mockResolvedValue(null);

      await expect(service.getMe('uuid-inexistente')).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });
});
