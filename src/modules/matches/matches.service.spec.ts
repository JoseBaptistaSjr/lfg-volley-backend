import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { MatchesService } from './matches.service';
import { Match } from '../../database/entities/match.entity';
import { MatchPlayer } from '../../database/entities/match-player.entity';
import { NotificationsService } from '../notifications/notifications.service';
import { AlertsService } from '../alerts/alerts.service';
import { MatchStatus, Modality } from '../../common/types/enums/match.enums';
import { CreateMatchDto } from './dto/create-match.dto';
import { UpdateMatchDto } from './dto/update-match.dto';

const ORGANIZER_ID = 'organizer-uuid-001';
const OTHER_USER_ID = 'other-uuid-002';
const MATCH_ID = 'match-uuid-001';

const makeMatch = (overrides: Partial<Match> = {}): Match =>
  ({
    id: MATCH_ID,
    organizer: { id: ORGANIZER_ID, name: 'Org', avatar_url: null } as never,
    organizer_id: ORGANIZER_ID,
    title: 'Vôlei da quinta',
    modality: Modality.V6,
    location_name: 'Quadra SESC',
    location_address: 'Rua Exemplo, 100',
    location_url: null,
    latitude: -23.5505,
    longitude: -46.6333,
    scheduled_at: new Date('2099-12-01T10:00:00Z'),
    min_players: 12,
    max_players: 14,
    level_filter: null,
    cost_per_player: null,
    pix_key: null,
    whatsapp_group_url: null,
    confirmation_deadline: new Date('2099-11-30T10:00:00Z'),
    cancel_deadline_hours: 2,
    status: MatchStatus.OPEN,
    created_at: new Date('2025-01-01'),
    updated_at: new Date('2025-01-01'),
    ...overrides,
  }) as Match;

describe('MatchesService', () => {
  let service: MatchesService;
  let matchRepository: jest.Mocked<{
    create: jest.Mock;
    save: jest.Mock;
    findOne: jest.Mock;
    createQueryBuilder: jest.Mock;
  }>;
  let matchPlayerRepository: {
    count: jest.Mock;
    find: jest.Mock;
    manager: { query: jest.Mock };
  };

  beforeEach(async () => {
    const mockQueryBuilder = {
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      getManyAndCount: jest.fn().mockResolvedValue([[], 0]),
    };

    // Mock do manager.transaction para testes de cancel
    const mockTransactionManager = {
      save: jest.fn().mockResolvedValue(undefined),
      createQueryBuilder: jest.fn().mockReturnValue({
        update: jest.fn().mockReturnThis(),
        set: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        execute: jest.fn().mockResolvedValue({ affected: 2 }),
      }),
    };

    matchRepository = {
      create: jest.fn(),
      save: jest.fn(),
      findOne: jest.fn(),
      createQueryBuilder: jest.fn().mockReturnValue(mockQueryBuilder),
      manager: {
        transaction: jest
          .fn()
          .mockImplementation(
            async (
              callback: (
                manager: typeof mockTransactionManager,
              ) => Promise<void>,
            ) => callback(mockTransactionManager),
          ),
      },
    } as never;

    // Exposto no escopo do describe para permitir asserções nos testes de findOne
    matchPlayerRepository = {
      count: jest.fn().mockResolvedValue(0),
      find: jest.fn().mockResolvedValue([]),
      manager: {
        query: jest.fn().mockResolvedValue([]),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MatchesService,
        { provide: getRepositoryToken(Match), useValue: matchRepository },
        {
          provide: getRepositoryToken(MatchPlayer),
          useValue: matchPlayerRepository,
        },
        {
          provide: NotificationsService,
          useValue: { sendPush: jest.fn() },
        },
        {
          provide: AlertsService,
          useValue: { triggerForMatch: jest.fn() },
        },
      ],
    }).compile();

    service = module.get<MatchesService>(MatchesService);
  });

  afterEach(() => jest.clearAllMocks());

  describe('create', () => {
    const createDto: CreateMatchDto = {
      modality: Modality.V6,
      location_name: 'Quadra SESC',
      location_address: 'Rua Exemplo, 100',
      latitude: -23.5505,
      longitude: -46.6333,
      scheduled_at: '2099-12-01T10:00:00Z',
      min_players: 12,
      max_players: 14,
      confirmation_deadline: '2099-11-30T10:00:00Z',
    };

    it('deve criar partida com status OPEN e retornar DTO', async () => {
      const match = makeMatch();
      matchRepository.create.mockReturnValue(match);
      matchRepository.save.mockResolvedValue(match);
      matchRepository.findOne.mockResolvedValue(match);

      const result = await service.create(ORGANIZER_ID, createDto);

      expect(matchRepository.create).toHaveBeenCalled();

      expect(matchRepository.save).toHaveBeenCalled();
      expect(result.id).toBe(MATCH_ID);
    });

    it('deve lançar BadRequestException se min_players < base da modalidade', async () => {
      await expect(
        service.create(ORGANIZER_ID, { ...createDto, min_players: 8 }),
      ).rejects.toThrow(BadRequestException);
    });

    it('deve lançar BadRequestException se max_players < min_players', async () => {
      await expect(
        service.create(ORGANIZER_ID, {
          ...createDto,
          min_players: 12,
          max_players: 10,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('deve lançar BadRequestException se scheduled_at está no passado', async () => {
      await expect(
        service.create(ORGANIZER_ID, {
          ...createDto,
          scheduled_at: '2020-01-01T10:00:00Z',
          confirmation_deadline: '2019-12-31T10:00:00Z',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('deve lançar BadRequestException se confirmation_deadline >= scheduled_at', async () => {
      await expect(
        service.create(ORGANIZER_ID, {
          ...createDto,
          scheduled_at: '2099-12-01T10:00:00Z',
          confirmation_deadline: '2099-12-01T10:00:00Z',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('deve lançar BadRequestException quando organizador não existe no banco (FK 23503)', async () => {
      const fkError = new QueryFailedError('INSERT', [], { code: '23503' });
      matchRepository.create.mockReturnValue(makeMatch());
      matchRepository.save.mockRejectedValue(fkError);

      await expect(service.create(ORGANIZER_ID, createDto)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('findNearby', () => {
    it('deve retornar lista paginada com meta', async () => {
      const match = makeMatch();
      // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
      const qb = matchRepository.createQueryBuilder();
      // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
      (qb.getManyAndCount as jest.Mock).mockResolvedValue([[match], 1]);

      const result = await service.findNearby({
        latitude: -23.5505,
        longitude: -46.6333,
        radius_km: 10,
        page: 1,
        limit: 20,
      });

      expect(result.meta.total).toBe(1);
      expect(result.data).toHaveLength(1);
    });

    it('deve retornar lista vazia quando não há partidas no raio', async () => {
      const result = await service.findNearby({
        latitude: -23.5505,
        longitude: -46.6333,
        radius_km: 1,
        page: 1,
        limit: 20,
      });

      expect(result.meta.total).toBe(0);
      expect(result.data).toHaveLength(0);
    });

    it('sem status na query, filtra por OPEN e CONFIRMED (lotadas continuam visíveis)', async () => {
      // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
      const qb = matchRepository.createQueryBuilder();

      await service.findNearby({
        latitude: -23.5505,
        longitude: -46.6333,
        page: 1,
        limit: 20,
      });

      // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
      expect(qb.andWhere).toHaveBeenCalledWith(
        'match.status IN (:...statuses)',
        {
          statuses: [MatchStatus.OPEN, MatchStatus.CONFIRMED],
        },
      );
      // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
      expect(qb.andWhere).not.toHaveBeenCalledWith('match.status = :status', {
        status: MatchStatus.OPEN,
      });
    });

    it('lista partida CONFIRMED lotada (confirmed_count === max_players)', async () => {
      const fullMatch = makeMatch({
        status: MatchStatus.CONFIRMED,
        max_players: 4,
      });
      // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
      const qb = matchRepository.createQueryBuilder();
      // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
      (qb.getManyAndCount as jest.Mock).mockResolvedValue([[fullMatch], 1]);
      matchPlayerRepository.manager.query.mockResolvedValue([
        { match_id: MATCH_ID, count: 4 },
      ]);

      const result = await service.findNearby({
        latitude: -23.5505,
        longitude: -46.6333,
        page: 1,
        limit: 20,
      });

      expect(result.data).toHaveLength(1);
      expect(result.data[0].status).toBe(MatchStatus.CONFIRMED);
      expect(result.data[0].confirmed_count).toBe(4);
    });

    it('com status explícito, aplica filtro exato de igualdade', async () => {
      // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
      const qb = matchRepository.createQueryBuilder();

      await service.findNearby({
        latitude: -23.5505,
        longitude: -46.6333,
        status: MatchStatus.CONFIRMED,
        page: 1,
        limit: 20,
      });

      // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
      expect(qb.andWhere).toHaveBeenCalledWith('match.status = :status', {
        status: MatchStatus.CONFIRMED,
      });
      // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
      expect(qb.andWhere).not.toHaveBeenCalledWith(
        'match.status IN (:...statuses)',
        { statuses: [MatchStatus.OPEN, MatchStatus.CONFIRMED] },
      );
    });
  });

  describe('findOne', () => {
    it('deve retornar partida existente', async () => {
      matchRepository.findOne.mockResolvedValue(makeMatch());

      const result = await service.findOne(MATCH_ID);

      expect(result.id).toBe(MATCH_ID);
    });

    it('deve lançar NotFoundException se partida não existir', async () => {
      matchRepository.findOne.mockResolvedValue(null);

      await expect(service.findOne('id-inexistente')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('update', () => {
    const updateDto: UpdateMatchDto = { title: 'Novo título' };

    it('deve atualizar e retornar partida', async () => {
      const match = makeMatch();
      matchRepository.findOne
        .mockResolvedValueOnce(match) // chamada do update
        .mockResolvedValueOnce(match); // chamada do findOne após save

      matchRepository.save.mockResolvedValue(match);

      const result = await service.update(MATCH_ID, ORGANIZER_ID, updateDto);

      expect(matchRepository.save).toHaveBeenCalled();
      expect(result.id).toBe(MATCH_ID);
    });

    it('deve lançar ForbiddenException se não é o organizador', async () => {
      matchRepository.findOne.mockResolvedValue(makeMatch());

      await expect(
        service.update(MATCH_ID, OTHER_USER_ID, updateDto),
      ).rejects.toThrow(ForbiddenException);
    });

    it('deve lançar NotFoundException se partida não existir', async () => {
      matchRepository.findOne.mockResolvedValue(null);

      await expect(
        service.update('id-inexistente', ORGANIZER_ID, updateDto),
      ).rejects.toThrow(NotFoundException);
    });

    it('deve lançar BadRequestException se status não é OPEN', async () => {
      matchRepository.findOne.mockResolvedValue(
        makeMatch({ status: MatchStatus.CANCELLED }),
      );

      await expect(
        service.update(MATCH_ID, ORGANIZER_ID, updateDto),
      ).rejects.toThrow(BadRequestException);
    });

    it('deve lançar BadRequestException se scheduled_at atualizado fica no passado', async () => {
      matchRepository.findOne.mockResolvedValue(makeMatch());

      await expect(
        service.update(MATCH_ID, ORGANIZER_ID, {
          scheduled_at: '2020-01-01T10:00:00Z',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('deve lançar BadRequestException se confirmation_deadline >= scheduled_at existente', async () => {
      // A partida existente tem scheduled_at '2099-12-01T10:00:00Z'
      // Atualizar só o deadline para depois da partida é inválido
      matchRepository.findOne.mockResolvedValue(makeMatch());

      await expect(
        service.update(MATCH_ID, ORGANIZER_ID, {
          confirmation_deadline: '2099-12-02T10:00:00Z',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('cancel', () => {
    it('deve cancelar match e match_players CONFIRMED/WAITLIST na mesma transação', async () => {
      const match = makeMatch({ organizer_id: ORGANIZER_ID });
      const cancelledMatch = makeMatch({
        organizer_id: ORGANIZER_ID,
        status: MatchStatus.CANCELLED,
      });
      // 1ª chamada: check inicial (OPEN). 2ª: findOne pós-transação já com CANCELLED.
      matchRepository.findOne
        .mockResolvedValueOnce({ ...match, organizer: { id: ORGANIZER_ID } })
        .mockResolvedValueOnce({
          ...cancelledMatch,
          organizer: { id: ORGANIZER_ID },
        });
      matchPlayerRepository.count.mockResolvedValue(0); // confirmed_count = 0 após cancel

      const result = await service.cancel(MATCH_ID, ORGANIZER_ID);

      // Transação foi chamada
      // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
      expect(matchRepository.manager.transaction).toHaveBeenCalled();
      // Status final é CANCELLED
      expect(result.status).toBe(MatchStatus.CANCELLED);
    });

    it('deve cancelar quando @RelationId não está populado mas organizer está carregado via relation', async () => {
      // Regressão: TypeORM com relations: ['organizer'] pode não popular o campo
      // @RelationId (organizer_id). O serviço deve usar match.organizer.id — garantido
      // pelo JOIN — em vez de match.organizer_id, que pode ser undefined em produção.
      const matchWithoutRelationId = {
        ...makeMatch({ status: MatchStatus.OPEN }),
        organizer_id: undefined as unknown as string,
        organizer: { id: ORGANIZER_ID },
      };
      matchRepository.findOne
        .mockResolvedValueOnce(matchWithoutRelationId)
        .mockResolvedValueOnce({
          ...makeMatch({ status: MatchStatus.CANCELLED }),
          organizer: { id: ORGANIZER_ID },
        });
      matchPlayerRepository.count.mockResolvedValue(0);

      const result = await service.cancel(MATCH_ID, ORGANIZER_ID);

      expect(result.status).toBe(MatchStatus.CANCELLED);
    });

    it('não deve finalizar cancel se update de players falha (rollback)', async () => {
      const match = makeMatch({ organizer_id: ORGANIZER_ID });
      matchRepository.findOne.mockResolvedValue({
        ...match,
        organizer: { id: ORGANIZER_ID },
      });

      // Simular falha no execute do QueryBuilder dentro da transação
      const failingTxManager = {
        save: jest.fn().mockResolvedValue(undefined),
        createQueryBuilder: jest.fn().mockReturnValue({
          update: jest.fn().mockReturnThis(),
          set: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          execute: jest.fn().mockRejectedValue(new Error('DB error')),
        }),
      };

      // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
      (matchRepository.manager.transaction as jest.Mock).mockImplementationOnce(
        async (callback: (m: typeof failingTxManager) => Promise<void>) =>
          callback(failingTxManager),
      );

      await expect(service.cancel(MATCH_ID, ORGANIZER_ID)).rejects.toThrow(
        'DB error',
      );

      // findOne final NÃO foi chamado (erro propagou antes da segunda chamada)
      expect(matchRepository.findOne).toHaveBeenCalledTimes(1);
    });

    it('deve lançar ForbiddenException se não é o organizador', async () => {
      matchRepository.findOne.mockResolvedValue(makeMatch());

      await expect(service.cancel(MATCH_ID, OTHER_USER_ID)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('deve lançar NotFoundException se partida não existir', async () => {
      matchRepository.findOne.mockResolvedValue(null);

      await expect(
        service.cancel('id-inexistente', ORGANIZER_ID),
      ).rejects.toThrow(NotFoundException);
    });

    it('deve lançar BadRequestException se partida já está cancelada', async () => {
      matchRepository.findOne.mockResolvedValue(
        makeMatch({ status: MatchStatus.CANCELLED }),
      );

      await expect(service.cancel(MATCH_ID, ORGANIZER_ID)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('findOrganized', () => {
    it('deve retornar partidas organizadas com confirmed_count', async () => {
      const match = makeMatch({ organizer_id: ORGANIZER_ID });
      matchRepository.findAndCount = jest.fn().mockResolvedValue([[match], 1]);
      matchPlayerRepository.manager.query.mockResolvedValue([
        { match_id: MATCH_ID, count: '3' },
      ]);

      const result = await service.findOrganized(ORGANIZER_ID, 1, 20);

      expect(result.data).toHaveLength(1);
      expect(result.data[0].confirmed_count).toBe(3);
      expect(result.meta.total).toBe(1);
      expect(result.meta.page).toBe(1);
    });

    it('deve retornar lista vazia se não há partidas organizadas', async () => {
      matchRepository.findAndCount = jest.fn().mockResolvedValue([[], 0]);

      const result = await service.findOrganized(ORGANIZER_ID, 1, 20);

      expect(result.data).toHaveLength(0);
      expect(result.meta.total).toBe(0);
      // Com array vazio, batch count NÃO deve ser chamado
      expect(matchPlayerRepository.manager.query).not.toHaveBeenCalled();
    });

    it('deve chamar populateConfirmedCounts (batch query com GROUP BY)', async () => {
      const match = makeMatch();
      matchRepository.findAndCount = jest.fn().mockResolvedValue([[match], 1]);
      matchPlayerRepository.manager.query.mockResolvedValue([]);

      await service.findOrganized(ORGANIZER_ID, 1, 20);

      expect(matchPlayerRepository.manager.query).toHaveBeenCalledWith(
        expect.stringContaining('GROUP BY match_id'),
        expect.any(Array),
      );
    });
  });

  describe('findParticipating', () => {
    it('deve retornar partidas em que o usuário participa com confirmed_count', async () => {
      const match = makeMatch();
      const mockQb = {
        innerJoin: jest.fn().mockReturnThis(),
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn().mockResolvedValue([[match], 1]),
      };
      matchRepository.createQueryBuilder = jest.fn().mockReturnValue(mockQb);
      matchPlayerRepository.manager.query.mockResolvedValue([
        { match_id: MATCH_ID, count: '5' },
      ]);

      const result = await service.findParticipating(ORGANIZER_ID, 1, 20);

      expect(result.data).toHaveLength(1);
      expect(result.data[0].confirmed_count).toBe(5);
      expect(result.meta.total).toBe(1);
    });

    it('deve retornar lista vazia se usuário não participa de nenhuma partida', async () => {
      const mockQb = {
        innerJoin: jest.fn().mockReturnThis(),
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn().mockResolvedValue([[], 0]),
      };
      matchRepository.createQueryBuilder = jest.fn().mockReturnValue(mockQb);

      const result = await service.findParticipating(ORGANIZER_ID, 1, 20);

      expect(result.data).toHaveLength(0);
      expect(matchPlayerRepository.manager.query).not.toHaveBeenCalled();
    });

    it('deve usar leftJoinAndSelect no organizer (não innerJoin)', async () => {
      const mockQb = {
        innerJoin: jest.fn().mockReturnThis(),
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn().mockResolvedValue([[], 0]),
      };
      matchRepository.createQueryBuilder = jest.fn().mockReturnValue(mockQb);

      await service.findParticipating(ORGANIZER_ID, 1, 20);

      // Garantir que organizer é carregado via leftJoinAndSelect (não innerJoin)
      expect(mockQb.leftJoinAndSelect).toHaveBeenCalledWith(
        'match.organizer',
        'organizer',
      );
    });
  });

  describe('findOne com filtro de campos sensíveis', () => {
    const PIX_KEY = 'pix@email.com';
    const WHATSAPP = 'https://chat.whatsapp.com/abc123';
    const CONFIRMED_USER_ID = 'confirmed-uuid-002';
    const ANONYMOUS_USER_ID = 'anon-uuid-003';

    const makeMatchWithPix = () =>
      makeMatch({
        organizer_id: ORGANIZER_ID,
        pix_key: PIX_KEY,
        whatsapp_group_url: WHATSAPP,
      });

    it('organizador vê pix_key sem query adicional de count', async () => {
      matchRepository.findOne.mockResolvedValue(makeMatchWithPix());
      // Apenas 1 count: confirmed_count geral. Sem segundo count para requesterId.
      matchPlayerRepository.count.mockResolvedValueOnce(5);

      const result = await service.findOne(MATCH_ID, ORGANIZER_ID);

      expect(matchPlayerRepository.count).toHaveBeenCalledTimes(1);
      expect(result.pix_key).toBe(PIX_KEY);
      expect(result.whatsapp_group_url).toBe(WHATSAPP);
    });

    it('jogador CONFIRMED vê pix_key', async () => {
      matchRepository.findOne.mockResolvedValue(makeMatchWithPix());
      matchPlayerRepository.count
        .mockResolvedValueOnce(5) // confirmed_count geral
        .mockResolvedValueOnce(1); // requesterId é CONFIRMED

      const result = await service.findOne(MATCH_ID, CONFIRMED_USER_ID);

      expect(matchPlayerRepository.count).toHaveBeenCalledTimes(2);
      expect(result.pix_key).toBe(PIX_KEY);
    });

    it('jogador não inscrito NÃO vê pix_key', async () => {
      matchRepository.findOne.mockResolvedValue(makeMatchWithPix());
      matchPlayerRepository.count
        .mockResolvedValueOnce(5) // confirmed_count geral
        .mockResolvedValueOnce(0); // requesterId NÃO é CONFIRMED

      const result = await service.findOne(MATCH_ID, ANONYMOUS_USER_ID);

      expect(result.pix_key).toBeNull();
      expect(result.whatsapp_group_url).toBeNull();
    });

    it('sem requesterId NÃO vê pix_key e não faz query adicional', async () => {
      matchRepository.findOne.mockResolvedValue(makeMatchWithPix());
      matchPlayerRepository.count.mockResolvedValueOnce(5); // só confirmed_count

      const result = await service.findOne(MATCH_ID);

      expect(matchPlayerRepository.count).toHaveBeenCalledTimes(1);
      expect(result.pix_key).toBeNull();
    });
  });
});
