import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { NotFoundException } from '@nestjs/common';
import { UsersService } from './users.service';
import { User } from '../../database/entities/user.entity';
import { MatchPlayer } from '../../database/entities/match-player.entity';
import { Rating } from '../../database/entities/rating.entity';
import { IAuthUser } from '../../common/types/auth-user.interface';
import { UpdateUserDto } from './dto/update-user.dto';
import { PlayerLevel } from '../../common/types/enums/user.enums';
import {
  MatchPlayerStatus,
  MatchStatus,
} from '../../common/types/enums/match.enums';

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
  let matchPlayerRepository: { count: jest.Mock };
  let ratingRepository: { count: jest.Mock; manager: { query: jest.Mock } };

  beforeEach(async () => {
    const mockRepository = {
      findOne: jest.fn(),
      create: jest.fn(),
      save: jest.fn(),
    };

    matchPlayerRepository = { count: jest.fn() };
    ratingRepository = {
      count: jest.fn(),
      manager: { query: jest.fn().mockResolvedValue([]) },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        {
          provide: getRepositoryToken(User),
          useValue: mockRepository,
        },
        {
          provide: getRepositoryToken(MatchPlayer),
          useValue: matchPlayerRepository,
        },
        {
          provide: getRepositoryToken(Rating),
          useValue: ratingRepository,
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

  describe('getPlayerStats', () => {
    it('deve retornar estatísticas zeradas para jogador sem histórico', async () => {
      userRepository.findOne.mockResolvedValue(makeUserEntity());
      matchPlayerRepository.count.mockResolvedValue(0);
      // Query combinada retorna sempre 1 linha com zeros quando não há avaliações
      ratingRepository.manager = {
        query: jest.fn().mockResolvedValue([
          {
            total: '0',
            below: '0',
            balanced: '0',
            above: '0',
            up: '0',
            down: '0',
          },
        ]),
      } as never;

      const result = await service.getPlayerStats('uuid-test-123');

      expect(result.total_matches).toBe(0);
      expect(result.total_ratings_received).toBe(0);
      expect(result.skill_votes.below).toBe(0);
      expect(result.skill_votes.balanced).toBe(0);
      expect(result.skill_votes.above).toBe(0);
      expect(result.conduct_votes.up).toBe(0);
      expect(result.conduct_votes.down).toBe(0);
    });

    it('deve retornar estatísticas agregadas corretamente', async () => {
      userRepository.findOne.mockResolvedValue(makeUserEntity());
      matchPlayerRepository.count.mockResolvedValue(5);
      // Uma única query combina total + skill_votes + conduct_votes
      ratingRepository.manager = {
        query: jest.fn().mockResolvedValue([
          {
            total: '10',
            below: '0',
            balanced: '6',
            above: '4',
            up: '8',
            down: '2',
          },
        ]),
      } as never;

      const result = await service.getPlayerStats('uuid-test-123');

      expect(result.total_matches).toBe(5);
      // Só conta participações CONFIRMED em partidas já encerradas
      expect(matchPlayerRepository.count).toHaveBeenCalledWith({
        where: {
          user: { id: 'uuid-test-123' },
          status: MatchPlayerStatus.CONFIRMED,
          match: { status: MatchStatus.CLOSED },
        },
      });
      expect(result.total_ratings_received).toBe(10);
      expect(result.skill_votes.balanced).toBe(6);
      expect(result.skill_votes.above).toBe(4);
      expect(result.skill_votes.below).toBe(0);
      expect(result.conduct_votes.up).toBe(8);
      expect(result.conduct_votes.down).toBe(2);
    });

    it('deve lançar NotFoundException se usuário não existe', async () => {
      userRepository.findOne.mockResolvedValue(null);

      await expect(service.getPlayerStats('uuid-inexistente')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('deve retornar has_cancellation_badge true com 3+ furos', async () => {
      userRepository.findOne.mockResolvedValue(
        makeUserEntity({ no_show_count: 3 }),
      );
      matchPlayerRepository.count.mockResolvedValue(5);
      ratingRepository.manager = {
        query: jest.fn().mockResolvedValue([
          {
            total: '0',
            below: '0',
            balanced: '0',
            above: '0',
            up: '0',
            down: '0',
          },
        ]),
      } as never;

      const result = await service.getPlayerStats('uuid-test-123');

      expect(result.has_cancellation_badge).toBe(true);
    });

    it('deve retornar has_cancellation_badge false com 2 furos', async () => {
      userRepository.findOne.mockResolvedValue(
        makeUserEntity({ no_show_count: 2 }),
      );
      matchPlayerRepository.count.mockResolvedValue(0);
      ratingRepository.manager = {
        query: jest.fn().mockResolvedValue([
          {
            total: '0',
            below: '0',
            balanced: '0',
            above: '0',
            up: '0',
            down: '0',
          },
        ]),
      } as never;

      const result = await service.getPlayerStats('uuid-test-123');

      expect(result.has_cancellation_badge).toBe(false);
    });

    it('deve retornar has_cancellation_badge false com 0 furos', async () => {
      userRepository.findOne.mockResolvedValue(
        makeUserEntity({ no_show_count: 0 }),
      );
      matchPlayerRepository.count.mockResolvedValue(0);
      ratingRepository.manager = {
        query: jest.fn().mockResolvedValue([
          {
            total: '0',
            below: '0',
            balanced: '0',
            above: '0',
            up: '0',
            down: '0',
          },
        ]),
      } as never;

      const result = await service.getPlayerStats('uuid-test-123');

      expect(result.has_cancellation_badge).toBe(false);
    });
  });
});
