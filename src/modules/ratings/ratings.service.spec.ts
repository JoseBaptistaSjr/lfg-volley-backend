import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { RatingsService } from './ratings.service';
import { Rating } from '../../database/entities/rating.entity';
import { Match } from '../../database/entities/match.entity';
import { MatchPlayer } from '../../database/entities/match-player.entity';
import {
  MatchPlayerStatus,
  MatchStatus,
  Modality,
} from '../../common/types/enums/match.enums';
import { SkillVote, ConductVote } from '../../common/types/enums/rating.enums';
import { CreateRatingDto } from './dto/create-rating.dto';

const MATCH_ID = 'match-uuid-001';
const RATER_ID = 'rater-uuid-001';
const RATED_ID = 'rated-uuid-002';
const RATING_ID = 'rating-uuid-001';

// scheduled_at no passado (23h atrás) — dentro da janela de avaliação
const withinWindow = new Date(Date.now() - 23 * 60 * 60 * 1000);
// scheduled_at no passado (25h atrás) — fora da janela
const outsideWindow = new Date(Date.now() - 25 * 60 * 60 * 1000);
// scheduled_at no futuro — partida não aconteceu
const futureDate = new Date(Date.now() + 24 * 60 * 60 * 1000);

const makeMatch = (overrides: Partial<Match> = {}): Match =>
  ({
    id: MATCH_ID,
    organizer_id: 'org-uuid-001',
    scheduled_at: withinWindow,
    status: MatchStatus.CONFIRMED,
    min_players: 12,
    max_players: 14,
    modality: Modality.V6,
    location_name: 'Quadra',
    location_address: 'Rua X',
    latitude: -23.5,
    longitude: -46.6,
    confirmation_deadline: new Date(),
    cancel_deadline_hours: 2,
    created_at: new Date(),
    updated_at: new Date(),
    ...overrides,
  }) as Match;

const makeMatchPlayer = (userId: string): MatchPlayer =>
  ({
    id: `mp-${userId}`,
    user_id: userId,
    match_id: MATCH_ID,
    status: MatchPlayerStatus.CONFIRMED,
    payment_status: 'PENDING' as never,
    position: null,
    created_at: new Date(),
    updated_at: new Date(),
  }) as unknown as MatchPlayer;

const makeRating = (): Rating =>
  ({
    id: RATING_ID,
    match_id: MATCH_ID,
    rater_id: RATER_ID,
    rated_id: RATED_ID,
    rater: { id: RATER_ID, name: 'Rater', avatar_url: null } as never,
    rated: { id: RATED_ID, name: 'Rated', avatar_url: null } as never,
    skill_vote: SkillVote.BALANCED,
    conduct_vote: ConductVote.UP,
    created_at: new Date(),
    updated_at: new Date(),
  }) as unknown as Rating;

const validDto: CreateRatingDto = {
  rated_id: RATED_ID,
  skill_vote: SkillVote.BALANCED,
  conduct_vote: ConductVote.UP,
};

describe('RatingsService', () => {
  let service: RatingsService;

  const mockRatingRepo = {
    findOne: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
    find: jest.fn(),
  };

  const mockMatchRepo = { findOne: jest.fn() };
  const mockMatchPlayerRepo = { findOne: jest.fn() };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RatingsService,
        { provide: getRepositoryToken(Rating), useValue: mockRatingRepo },
        { provide: getRepositoryToken(Match), useValue: mockMatchRepo },
        {
          provide: getRepositoryToken(MatchPlayer),
          useValue: mockMatchPlayerRepo,
        },
      ],
    }).compile();

    service = module.get<RatingsService>(RatingsService);
  });

  afterEach(() => jest.clearAllMocks());

  describe('create', () => {
    it('deve criar avaliação com sucesso dentro da janela de 24h', async () => {
      mockMatchRepo.findOne.mockResolvedValue(makeMatch());
      mockMatchPlayerRepo.findOne
        .mockResolvedValueOnce(makeMatchPlayer(RATER_ID))
        .mockResolvedValueOnce(makeMatchPlayer(RATED_ID));
      mockRatingRepo.findOne
        .mockResolvedValueOnce(null) // sem duplicata
        .mockResolvedValueOnce(makeRating()); // reload
      mockRatingRepo.create.mockReturnValue(makeRating());
      mockRatingRepo.save.mockResolvedValue(makeRating());

      const result = await service.create(MATCH_ID, RATER_ID, validDto);

      expect(mockRatingRepo.save).toHaveBeenCalled();
      expect(result.skill_vote).toBe(SkillVote.BALANCED);
    });

    it('deve lançar NotFoundException se match não existe', async () => {
      mockMatchRepo.findOne.mockResolvedValue(null);

      await expect(
        service.create(MATCH_ID, RATER_ID, validDto),
      ).rejects.toThrow(NotFoundException);
    });

    it('deve lançar NotFoundException se rater não participou (PERMISSÃO PRIMEIRO)', async () => {
      // Match existe mas rater não participou → NotFoundException antes de checks temporais
      mockMatchRepo.findOne.mockResolvedValue(
        makeMatch({ scheduled_at: futureDate }),
      );
      mockMatchPlayerRepo.findOne.mockResolvedValueOnce(null);

      await expect(
        service.create(MATCH_ID, RATER_ID, validDto),
      ).rejects.toThrow(NotFoundException);

      // Verificar que não chegou aos checks temporais (matchPlayerRepo chamado apenas 1x)
      expect(mockMatchPlayerRepo.findOne).toHaveBeenCalledTimes(1);
    });

    it('deve lançar BadRequestException se partida ainda não aconteceu', async () => {
      mockMatchRepo.findOne.mockResolvedValue(
        makeMatch({ scheduled_at: futureDate }),
      );
      mockMatchPlayerRepo.findOne.mockResolvedValueOnce(
        makeMatchPlayer(RATER_ID),
      );

      await expect(
        service.create(MATCH_ID, RATER_ID, validDto),
      ).rejects.toThrow(BadRequestException);
    });

    it('deve lançar BadRequestException se match está OPEN', async () => {
      mockMatchRepo.findOne.mockResolvedValue(
        makeMatch({ status: MatchStatus.OPEN }),
      );
      mockMatchPlayerRepo.findOne.mockResolvedValueOnce(
        makeMatchPlayer(RATER_ID),
      );

      await expect(
        service.create(MATCH_ID, RATER_ID, validDto),
      ).rejects.toThrow(BadRequestException);
    });

    it('deve lançar BadRequestException se match está CANCELLED', async () => {
      mockMatchRepo.findOne.mockResolvedValue(
        makeMatch({ status: MatchStatus.CANCELLED }),
      );
      mockMatchPlayerRepo.findOne.mockResolvedValueOnce(
        makeMatchPlayer(RATER_ID),
      );

      await expect(
        service.create(MATCH_ID, RATER_ID, validDto),
      ).rejects.toThrow(BadRequestException);
    });

    it('deve criar com sucesso quando scheduled_at é 23h atrás (dentro da janela)', async () => {
      mockMatchRepo.findOne.mockResolvedValue(
        makeMatch({ scheduled_at: withinWindow }),
      );
      mockMatchPlayerRepo.findOne
        .mockResolvedValueOnce(makeMatchPlayer(RATER_ID))
        .mockResolvedValueOnce(makeMatchPlayer(RATED_ID));
      mockRatingRepo.findOne
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(makeRating());
      mockRatingRepo.create.mockReturnValue(makeRating());
      mockRatingRepo.save.mockResolvedValue(makeRating());

      await expect(
        service.create(MATCH_ID, RATER_ID, validDto),
      ).resolves.toBeDefined();
    });

    it('deve lançar BadRequestException quando scheduled_at é 25h atrás (fora da janela)', async () => {
      mockMatchRepo.findOne.mockResolvedValue(
        makeMatch({ scheduled_at: outsideWindow }),
      );
      mockMatchPlayerRepo.findOne.mockResolvedValueOnce(
        makeMatchPlayer(RATER_ID),
      );

      await expect(
        service.create(MATCH_ID, RATER_ID, validDto),
      ).rejects.toThrow(BadRequestException);
    });

    it('deve lançar BadRequestException em auto-avaliação', async () => {
      mockMatchRepo.findOne.mockResolvedValue(makeMatch());
      mockMatchPlayerRepo.findOne.mockResolvedValueOnce(
        makeMatchPlayer(RATER_ID),
      );

      await expect(
        service.create(MATCH_ID, RATER_ID, { ...validDto, rated_id: RATER_ID }),
      ).rejects.toThrow(BadRequestException);
    });

    it('deve lançar NotFoundException se rated não participou', async () => {
      mockMatchRepo.findOne.mockResolvedValue(makeMatch());
      mockMatchPlayerRepo.findOne
        .mockResolvedValueOnce(makeMatchPlayer(RATER_ID))
        .mockResolvedValueOnce(null);

      await expect(
        service.create(MATCH_ID, RATER_ID, validDto),
      ).rejects.toThrow(NotFoundException);
    });

    it('deve lançar ConflictException se avaliação duplicada (via findOne, não try/catch)', async () => {
      mockMatchRepo.findOne.mockResolvedValue(makeMatch());
      mockMatchPlayerRepo.findOne
        .mockResolvedValueOnce(makeMatchPlayer(RATER_ID))
        .mockResolvedValueOnce(makeMatchPlayer(RATED_ID));
      mockRatingRepo.findOne.mockResolvedValueOnce(makeRating()); // duplicata

      await expect(
        service.create(MATCH_ID, RATER_ID, validDto),
      ).rejects.toThrow(ConflictException);

      // Garantir que create/save NÃO foram chamados
      expect(mockRatingRepo.create).not.toHaveBeenCalled();
      expect(mockRatingRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('findByMatch', () => {
    it('deve retornar apenas avaliações feitas pelo rater', async () => {
      mockMatchRepo.findOne.mockResolvedValue(makeMatch());
      mockMatchPlayerRepo.findOne.mockResolvedValueOnce(
        makeMatchPlayer(RATER_ID),
      );
      mockRatingRepo.find.mockResolvedValue([makeRating()]);

      const result = await service.findByMatch(MATCH_ID, RATER_ID);

      expect(result).toHaveLength(1);

      // expect.objectContaining retorna `any` — supressão necessária nos aninhados.
      /* eslint-disable @typescript-eslint/no-unsafe-assignment */
      expect(mockRatingRepo.find).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            rater: expect.objectContaining({ id: RATER_ID }),
          }),
        }),
      );
      /* eslint-enable @typescript-eslint/no-unsafe-assignment */
    });

    it('deve lançar NotFoundException se match não existe', async () => {
      mockMatchRepo.findOne.mockResolvedValue(null);

      await expect(
        service.findByMatch('id-inexistente', RATER_ID),
      ).rejects.toThrow(NotFoundException);
    });

    it('deve lançar NotFoundException se rater não participou da partida', async () => {
      mockMatchRepo.findOne.mockResolvedValue(makeMatch());
      mockMatchPlayerRepo.findOne.mockResolvedValueOnce(null);

      await expect(service.findByMatch(MATCH_ID, RATER_ID)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('deve retornar array vazio se rater não avaliou ninguém', async () => {
      mockMatchRepo.findOne.mockResolvedValue(makeMatch());
      mockMatchPlayerRepo.findOne.mockResolvedValueOnce(
        makeMatchPlayer(RATER_ID),
      );
      mockRatingRepo.find.mockResolvedValue([]);

      const result = await service.findByMatch(MATCH_ID, RATER_ID);

      expect(result).toHaveLength(0);
    });
  });
});
