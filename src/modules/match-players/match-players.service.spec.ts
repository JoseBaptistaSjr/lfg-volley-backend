import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { MatchPlayersService } from './match-players.service';
import { MatchPlayer } from '../../database/entities/match-player.entity';
import { Match } from '../../database/entities/match.entity';
import { User } from '../../database/entities/user.entity';
import { NotificationsService } from '../notifications/notifications.service';
import {
  MatchPlayerStatus,
  MatchStatus,
  Modality,
  PaymentStatus,
} from '../../common/types/enums/match.enums';

const MATCH_ID = 'match-uuid-001';
const USER_ID = 'user-uuid-001';
const OTHER_USER_ID = 'user-uuid-002';
const MP_ID = 'mp-uuid-001';

const makeMatch = (overrides: Partial<Match> = {}): Match =>
  ({
    id: MATCH_ID,
    organizer_id: OTHER_USER_ID,
    organizer: { id: OTHER_USER_ID } as never,
    modality: Modality.V6,
    min_players: 12,
    max_players: 14,
    status: MatchStatus.OPEN,
    location_name: 'Quadra',
    location_address: 'Rua X',
    latitude: -23.5,
    longitude: -46.6,
    scheduled_at: new Date('2099-12-01'),
    confirmation_deadline: new Date('2099-11-30'),
    cancel_deadline_hours: 2,
    created_at: new Date(),
    updated_at: new Date(),
    ...overrides,
  }) as Match;

const makeMatchPlayer = (overrides: Partial<MatchPlayer> = {}): MatchPlayer =>
  ({
    id: MP_ID,
    match_id: MATCH_ID,
    user_id: USER_ID,
    user: { id: USER_ID, name: 'Jogador', avatar_url: null } as never,
    match: makeMatch(),
    status: MatchPlayerStatus.CONFIRMED,
    payment_status: PaymentStatus.PENDING,
    position: null,
    created_at: new Date(),
    updated_at: new Date(),
    ...overrides,
  }) as MatchPlayer;

describe('MatchPlayersService', () => {
  let service: MatchPlayersService;
  let notificationsService: { sendPush: jest.Mock };

  // Mock do manager da transação
  const mockManager = {
    findOne: jest.fn(),
    save: jest.fn(),
    count: jest.fn(),
    find: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    query: jest.fn(),
    increment: jest.fn(), // para no_show_count
  };

  // Mock do queryRunner
  const mockQr = {
    connect: jest.fn(),
    startTransaction: jest.fn(),
    commitTransaction: jest.fn(),
    rollbackTransaction: jest.fn(),
    release: jest.fn(),
    manager: mockManager,
  };

  // Mock do DataSource
  const mockDataSource = {
    createQueryRunner: jest.fn().mockReturnValue(mockQr),
  };

  // Mock dos repositories (usados fora das transações)
  const mockMatchPlayerRepo = {
    findOne: jest.fn(),
    find: jest.fn().mockResolvedValue([]),
    createQueryBuilder: jest.fn(),
    save: jest.fn(),
  };

  const mockMatchRepo = {
    findOne: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MatchPlayersService,
        {
          provide: getRepositoryToken(MatchPlayer),
          useValue: mockMatchPlayerRepo,
        },
        {
          provide: getRepositoryToken(Match),
          useValue: mockMatchRepo,
        },
        {
          provide: DataSource,
          useValue: mockDataSource,
        },
        {
          provide: NotificationsService,
          useValue: { sendPush: jest.fn() },
        },
      ],
    }).compile();

    service = module.get<MatchPlayersService>(MatchPlayersService);
    notificationsService = module.get(NotificationsService);
  });

  afterEach(() => jest.clearAllMocks());

  describe('join', () => {
    it('deve entrar como CONFIRMED quando há vaga', async () => {
      mockManager.findOne
        .mockResolvedValueOnce(makeMatch()) // lock do match
        .mockResolvedValueOnce(null); // match_player existente
      mockManager.count.mockResolvedValue(10); // 10 confirmados < max 14
      mockManager.create.mockReturnValue(makeMatchPlayer());
      mockManager.save.mockResolvedValue(makeMatchPlayer());
      mockMatchPlayerRepo.findOne.mockResolvedValue(
        makeMatchPlayer({ status: MatchPlayerStatus.CONFIRMED }),
      );

      const result = await service.join(MATCH_ID, USER_ID);

      expect(mockQr.commitTransaction).toHaveBeenCalled();
      expect(result.status).toBe(MatchPlayerStatus.CONFIRMED);
    });

    it('deve entrar como WAITLIST quando partida está lotada', async () => {
      mockManager.findOne
        .mockResolvedValueOnce(makeMatch()) // lock do match
        .mockResolvedValueOnce(null); // match_player existente
      mockManager.count.mockResolvedValue(14); // 14 = max_players
      mockManager.query.mockResolvedValue([{ next: '1' }]);
      mockManager.create.mockReturnValue(
        makeMatchPlayer({ status: MatchPlayerStatus.WAITLIST, position: 1 }),
      );
      mockManager.save.mockResolvedValue(
        makeMatchPlayer({ status: MatchPlayerStatus.WAITLIST, position: 1 }),
      );
      mockMatchPlayerRepo.findOne.mockResolvedValue(
        makeMatchPlayer({ status: MatchPlayerStatus.WAITLIST, position: 1 }),
      );

      const result = await service.join(MATCH_ID, USER_ID);

      expect(result.status).toBe(MatchPlayerStatus.WAITLIST);
      expect(result.position).toBe(1);
    });

    it('deve lançar NotFoundException se match não existe', async () => {
      mockManager.findOne.mockResolvedValueOnce(null);

      await expect(service.join('id-inexistente', USER_ID)).rejects.toThrow(
        NotFoundException,
      );
      expect(mockQr.rollbackTransaction).toHaveBeenCalled();
    });

    it('deve lançar ConflictException se já está inscrito', async () => {
      mockManager.findOne
        .mockResolvedValueOnce(makeMatch())
        .mockResolvedValueOnce(
          makeMatchPlayer({ status: MatchPlayerStatus.CONFIRMED }),
        );

      await expect(service.join(MATCH_ID, USER_ID)).rejects.toThrow(
        ConflictException,
      );
      expect(mockQr.rollbackTransaction).toHaveBeenCalled();
    });

    it('deve lançar BadRequestException se match está CANCELLED', async () => {
      mockManager.findOne.mockResolvedValueOnce(
        makeMatch({ status: MatchStatus.CANCELLED }),
      );

      await expect(service.join(MATCH_ID, USER_ID)).rejects.toThrow(
        BadRequestException,
      );
      expect(mockQr.rollbackTransaction).toHaveBeenCalled();
    });

    it('deve reativar registro CANCELLED→CONFIRMED se há vaga', async () => {
      const cancelledMp = makeMatchPlayer({
        status: MatchPlayerStatus.CANCELLED,
      });
      mockManager.findOne
        .mockResolvedValueOnce(makeMatch())
        .mockResolvedValueOnce(cancelledMp);
      mockManager.count.mockResolvedValue(10);
      mockManager.save.mockResolvedValue(
        makeMatchPlayer({ status: MatchPlayerStatus.CONFIRMED }),
      );
      mockMatchPlayerRepo.findOne.mockResolvedValue(
        makeMatchPlayer({ status: MatchPlayerStatus.CONFIRMED }),
      );

      const result = await service.join(MATCH_ID, USER_ID);

      expect(mockManager.save).toHaveBeenCalled();
      expect(result.status).toBe(MatchPlayerStatus.CONFIRMED);
    });

    it('deve atualizar match para CONFIRMED ao atingir min_players', async () => {
      // 11 confirmados, min=12 → ao entrar o 12º deve transitar para CONFIRMED
      mockManager.findOne
        .mockResolvedValueOnce(
          makeMatch({ min_players: 12, status: MatchStatus.OPEN }),
        )
        .mockResolvedValueOnce(null);
      mockManager.count.mockResolvedValue(11); // count antes = 11, +1 = 12 = min
      mockManager.create.mockReturnValue(makeMatchPlayer());
      mockManager.save.mockResolvedValue(makeMatchPlayer());
      mockMatchPlayerRepo.findOne.mockResolvedValue(makeMatchPlayer());

      await service.join(MATCH_ID, USER_ID);

      expect(mockManager.update).toHaveBeenCalledWith(Match, MATCH_ID, {
        status: MatchStatus.CONFIRMED,
      });
    });

    it('deve reativar registro REMOVED→CONFIRMED ao reentrar (remover não bane)', async () => {
      const removedMp = makeMatchPlayer({
        status: MatchPlayerStatus.REMOVED,
      });
      mockManager.findOne
        .mockResolvedValueOnce(makeMatch())
        .mockResolvedValueOnce(removedMp);
      mockManager.count.mockResolvedValue(10);
      mockManager.save.mockResolvedValue(
        makeMatchPlayer({ status: MatchPlayerStatus.CONFIRMED }),
      );
      mockMatchPlayerRepo.findOne.mockResolvedValue(
        makeMatchPlayer({ status: MatchPlayerStatus.CONFIRMED }),
      );

      const result = await service.join(MATCH_ID, USER_ID);

      expect(mockManager.save).toHaveBeenCalled();
      expect(result.status).toBe(MatchPlayerStatus.CONFIRMED);
    });

    it('deve fazer rollback em caso de erro inesperado', async () => {
      mockManager.findOne.mockRejectedValue(new Error('DB error'));

      await expect(service.join(MATCH_ID, USER_ID)).rejects.toThrow('DB error');
      expect(mockQr.rollbackTransaction).toHaveBeenCalled();
      expect(mockQr.release).toHaveBeenCalled();
    });

    it('deve lançar BadRequestException se partida já aconteceu', async () => {
      mockManager.findOne.mockResolvedValueOnce(
        makeMatch({ scheduled_at: new Date(Date.now() - 60 * 60 * 1000) }), // 1h atrás
      );

      await expect(service.join(MATCH_ID, USER_ID)).rejects.toThrow(
        BadRequestException,
      );
      expect(mockQr.rollbackTransaction).toHaveBeenCalled();
    });
  });

  describe('leave', () => {
    it('deve sair CONFIRMED, promover waitlist e permanecer CONFIRMED no match', async () => {
      const waitlisted = makeMatchPlayer({
        id: 'mp-uuid-002',
        user_id: OTHER_USER_ID,
        status: MatchPlayerStatus.WAITLIST,
        position: 1,
      });
      mockManager.findOne
        .mockResolvedValueOnce(makeMatch({ status: MatchStatus.CONFIRMED }))
        .mockResolvedValueOnce(makeMatchPlayer()) // match_player do user
        .mockResolvedValueOnce(waitlisted); // próximo da waitlist
      mockManager.save.mockResolvedValue(
        makeMatchPlayer({
          status: MatchPlayerStatus.CANCELLED,
        }),
      );
      mockManager.count.mockResolvedValue(12); // ainda acima do mínimo após saída
      mockMatchPlayerRepo.findOne.mockResolvedValue(
        makeMatchPlayer({ status: MatchPlayerStatus.CANCELLED }),
      );

      const result = await service.leave(MATCH_ID, USER_ID);

      expect(mockManager.save).toHaveBeenCalledTimes(2); // cancela + promove
      expect(result.status).toBe(MatchPlayerStatus.CANCELLED);
    });

    it('deve sair CONFIRMED sem waitlist e sem alterar match status quando acima do mínimo', async () => {
      mockManager.findOne
        .mockResolvedValueOnce(makeMatch({ status: MatchStatus.CONFIRMED }))
        .mockResolvedValueOnce(makeMatchPlayer())
        .mockResolvedValueOnce(null); // sem waitlist
      mockManager.save.mockResolvedValue(
        makeMatchPlayer({
          status: MatchPlayerStatus.CANCELLED,
        }),
      );
      mockManager.count.mockResolvedValue(12); // acima do mínimo (12)
      mockMatchPlayerRepo.findOne.mockResolvedValue(
        makeMatchPlayer({ status: MatchPlayerStatus.CANCELLED }),
      );

      await service.leave(MATCH_ID, USER_ID);

      expect(mockManager.update).not.toHaveBeenCalled();
    });

    it('deve sair WAITLIST sem promover e sem verificar quórum', async () => {
      mockManager.findOne
        .mockResolvedValueOnce(makeMatch())
        .mockResolvedValueOnce(
          makeMatchPlayer({ status: MatchPlayerStatus.WAITLIST, position: 1 }),
        );
      mockManager.save.mockResolvedValue(
        makeMatchPlayer({ status: MatchPlayerStatus.CANCELLED }),
      );
      mockMatchPlayerRepo.findOne.mockResolvedValue(
        makeMatchPlayer({ status: MatchPlayerStatus.CANCELLED }),
      );

      await service.leave(MATCH_ID, USER_ID);

      // Não deve buscar próximo na waitlist nem contar confirmados
      expect(mockManager.count).not.toHaveBeenCalled();
    });

    it('deve reverter match para OPEN ao cair abaixo do mínimo', async () => {
      mockManager.findOne
        .mockResolvedValueOnce(makeMatch({ status: MatchStatus.CONFIRMED }))
        .mockResolvedValueOnce(makeMatchPlayer())
        .mockResolvedValueOnce(null); // sem waitlist
      mockManager.save.mockResolvedValue(makeMatchPlayer());
      mockManager.count.mockResolvedValue(10); // abaixo do min 12
      mockMatchPlayerRepo.findOne.mockResolvedValue(makeMatchPlayer());

      await service.leave(MATCH_ID, USER_ID);

      expect(mockManager.update).toHaveBeenCalledWith(Match, MATCH_ID, {
        status: MatchStatus.OPEN,
      });
    });

    it('deve lançar NotFoundException se não está inscrito', async () => {
      mockManager.findOne
        .mockResolvedValueOnce(makeMatch())
        .mockResolvedValueOnce(null); // match_player não encontrado

      await expect(service.leave(MATCH_ID, USER_ID)).rejects.toThrow(
        NotFoundException,
      );
      expect(mockQr.rollbackTransaction).toHaveBeenCalled();
    });

    it('deve lançar BadRequestException se match está CANCELLED', async () => {
      mockManager.findOne.mockResolvedValueOnce(
        makeMatch({ status: MatchStatus.CANCELLED }),
      );

      await expect(service.leave(MATCH_ID, USER_ID)).rejects.toThrow(
        BadRequestException,
      );
      expect(mockQr.rollbackTransaction).toHaveBeenCalled();
    });

    it('deve lançar BadRequestException se match está CLOSED', async () => {
      mockManager.findOne.mockResolvedValueOnce(
        makeMatch({ status: MatchStatus.CLOSED }),
      );

      await expect(service.leave(MATCH_ID, USER_ID)).rejects.toThrow(
        BadRequestException,
      );
      expect(mockQr.rollbackTransaction).toHaveBeenCalled();
    });

    it('deve lançar BadRequestException se partida já aconteceu', async () => {
      mockManager.findOne.mockResolvedValueOnce(
        makeMatch({ scheduled_at: new Date(Date.now() - 60 * 60 * 1000) }),
      );

      await expect(service.leave(MATCH_ID, USER_ID)).rejects.toThrow(
        BadRequestException,
      );
      expect(mockQr.rollbackTransaction).toHaveBeenCalled();
    });

    it('deve registrar no_show ao sair CONFIRMED fora do prazo', async () => {
      // Partida em 1h, prazo = 2h → já passou o prazo (agora > scheduled_at - 2h)
      const futureMatch = makeMatch({
        status: MatchStatus.CONFIRMED,
        scheduled_at: new Date(Date.now() + 1 * 60 * 60 * 1000),
        cancel_deadline_hours: 2,
      });
      mockManager.findOne
        .mockResolvedValueOnce(futureMatch)
        .mockResolvedValueOnce(makeMatchPlayer())
        .mockResolvedValueOnce(null); // sem waitlist
      mockManager.save.mockResolvedValue(
        makeMatchPlayer({ status: MatchPlayerStatus.CANCELLED }),
      );
      mockManager.count.mockResolvedValue(12);
      mockMatchPlayerRepo.findOne.mockResolvedValue(
        makeMatchPlayer({ status: MatchPlayerStatus.CANCELLED }),
      );

      await service.leave(MATCH_ID, USER_ID);

      expect(mockManager.increment).toHaveBeenCalledWith(
        User,
        { id: USER_ID },
        'no_show_count',
        1,
      );
    });

    it('não deve registrar no_show ao sair CONFIRMED dentro do prazo', async () => {
      // Partida em 5h, prazo = 2h → still within deadline (5h > 2h)
      const futureMatch = makeMatch({
        status: MatchStatus.CONFIRMED,
        scheduled_at: new Date(Date.now() + 5 * 60 * 60 * 1000),
        cancel_deadline_hours: 2,
      });
      mockManager.findOne
        .mockResolvedValueOnce(futureMatch)
        .mockResolvedValueOnce(makeMatchPlayer())
        .mockResolvedValueOnce(null);
      mockManager.save.mockResolvedValue(makeMatchPlayer());
      mockManager.count.mockResolvedValue(12);
      mockMatchPlayerRepo.findOne.mockResolvedValue(makeMatchPlayer());

      await service.leave(MATCH_ID, USER_ID);

      expect(mockManager.increment).not.toHaveBeenCalled();
    });

    it('não deve registrar no_show ao sair WAITLIST mesmo fora do prazo', async () => {
      // WAITLIST: saída sempre sem furo, independente do prazo
      const futureMatch = makeMatch({
        scheduled_at: new Date(Date.now() + 1 * 60 * 60 * 1000),
        cancel_deadline_hours: 2,
      });
      mockManager.findOne
        .mockResolvedValueOnce(futureMatch)
        .mockResolvedValueOnce(
          makeMatchPlayer({ status: MatchPlayerStatus.WAITLIST, position: 1 }),
        );
      mockManager.save.mockResolvedValue(
        makeMatchPlayer({ status: MatchPlayerStatus.CANCELLED }),
      );
      mockMatchPlayerRepo.findOne.mockResolvedValue(makeMatchPlayer());

      await service.leave(MATCH_ID, USER_ID);

      expect(mockManager.increment).not.toHaveBeenCalled();
    });

    it('não deve registrar no_show com cancel_deadline_hours = 0', async () => {
      // deadline = scheduled_at, partida daqui 1h → now < deadline → sem furo
      const futureMatch = makeMatch({
        scheduled_at: new Date(Date.now() + 1 * 60 * 60 * 1000),
        cancel_deadline_hours: 0,
      });
      mockManager.findOne
        .mockResolvedValueOnce(futureMatch)
        .mockResolvedValueOnce(makeMatchPlayer())
        .mockResolvedValueOnce(null);
      mockManager.save.mockResolvedValue(makeMatchPlayer());
      mockManager.count.mockResolvedValue(12);
      mockMatchPlayerRepo.findOne.mockResolvedValue(makeMatchPlayer());

      await service.leave(MATCH_ID, USER_ID);

      expect(mockManager.increment).not.toHaveBeenCalled();
    });
  });

  describe('listPlayers', () => {
    it('deve retornar CONFIRMED e WAITLIST ordenados', async () => {
      const confirmed = makeMatchPlayer();
      const waitlisted = makeMatchPlayer({
        id: 'mp-uuid-002',
        status: MatchPlayerStatus.WAITLIST,
        position: 1,
      });
      mockMatchRepo.findOne.mockResolvedValue(makeMatch());

      const mockQb = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        addOrderBy: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([confirmed, waitlisted]),
      };
      mockMatchPlayerRepo.createQueryBuilder = jest
        .fn()
        .mockReturnValue(mockQb);

      const result = await service.listPlayers(MATCH_ID);

      expect(result).toHaveLength(2);
    });

    it('deve lançar NotFoundException se match não existe', async () => {
      mockMatchRepo.findOne.mockResolvedValue(null);

      await expect(service.listPlayers('id-inexistente')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('não deve retornar jogadores CANCELLED', async () => {
      mockMatchRepo.findOne.mockResolvedValue(makeMatch());

      const mockQb = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        addOrderBy: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([]), // filtro aplicado
      };
      mockMatchPlayerRepo.createQueryBuilder = jest
        .fn()
        .mockReturnValue(mockQb);

      const result = await service.listPlayers(MATCH_ID);

      // Verificar que andWhere foi chamado com os statuses corretos.
      // expect.objectContaining e expect.arrayContaining retornam `any` — supressão necessária.
      /* eslint-disable @typescript-eslint/no-unsafe-assignment */
      expect(mockQb.andWhere).toHaveBeenCalledWith(
        expect.stringContaining('status IN'),
        expect.objectContaining({
          statuses: expect.arrayContaining([
            MatchPlayerStatus.CONFIRMED,
            MatchPlayerStatus.WAITLIST,
          ]),
        }),
      );
      /* eslint-enable @typescript-eslint/no-unsafe-assignment */
      expect(result).toHaveLength(0);
    });
  });

  describe('updatePayment', () => {
    it('deve alternar de PENDING para PAID', async () => {
      const mp = makeMatchPlayer({ payment_status: PaymentStatus.PENDING });
      mockMatchRepo.findOne.mockResolvedValue(
        makeMatch({ organizer_id: OTHER_USER_ID }),
      );
      mockMatchPlayerRepo.findOne.mockResolvedValue(mp);
      mockMatchPlayerRepo.save.mockResolvedValue(mp);

      const result = await service.updatePayment(
        MATCH_ID,
        USER_ID,
        OTHER_USER_ID,
      );

      expect(mockMatchPlayerRepo.save).toHaveBeenCalled();
      expect(result.payment_status).toBe(PaymentStatus.PAID);
    });

    it('deve alternar de PAID para PENDING', async () => {
      const mp = makeMatchPlayer({ payment_status: PaymentStatus.PAID });
      mockMatchRepo.findOne.mockResolvedValue(
        makeMatch({ organizer_id: OTHER_USER_ID }),
      );
      mockMatchPlayerRepo.findOne.mockResolvedValue(mp);
      mockMatchPlayerRepo.save.mockResolvedValue(mp);

      const result = await service.updatePayment(
        MATCH_ID,
        USER_ID,
        OTHER_USER_ID,
      );

      expect(result.payment_status).toBe(PaymentStatus.PENDING);
    });

    it('deve lançar NotFoundException se match não existe', async () => {
      mockMatchRepo.findOne.mockResolvedValue(null);

      await expect(
        service.updatePayment(MATCH_ID, USER_ID, OTHER_USER_ID),
      ).rejects.toThrow(NotFoundException);
    });

    it('deve lançar ForbiddenException se não é o organizador', async () => {
      mockMatchRepo.findOne.mockResolvedValue(
        makeMatch({ organizer_id: OTHER_USER_ID }),
      );

      await expect(
        service.updatePayment(MATCH_ID, USER_ID, USER_ID),
      ).rejects.toThrow(ForbiddenException);
    });

    it('deve lançar NotFoundException se jogador não está inscrito', async () => {
      mockMatchRepo.findOne.mockResolvedValue(
        makeMatch({ organizer_id: OTHER_USER_ID }),
      );
      mockMatchPlayerRepo.findOne.mockResolvedValue(null);

      await expect(
        service.updatePayment(MATCH_ID, USER_ID, OTHER_USER_ID),
      ).rejects.toThrow(NotFoundException);
    });

    it('deve lançar BadRequestException se match está CANCELLED', async () => {
      mockMatchRepo.findOne.mockResolvedValue(
        makeMatch({
          organizer_id: OTHER_USER_ID,
          status: MatchStatus.CANCELLED,
        }),
      );

      await expect(
        service.updatePayment(MATCH_ID, USER_ID, OTHER_USER_ID),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('removePlayer', () => {
    it('deve remover CONFIRMED com promoção de waitlist', async () => {
      const waitlisted = makeMatchPlayer({
        id: 'mp-uuid-003',
        user_id: 'user-uuid-003',
        status: MatchPlayerStatus.WAITLIST,
        position: 1,
      });
      mockManager.findOne
        .mockResolvedValueOnce(
          makeMatch({
            organizer_id: OTHER_USER_ID,
            status: MatchStatus.CONFIRMED,
          }),
        )
        .mockResolvedValueOnce(makeMatchPlayer())
        .mockResolvedValueOnce(waitlisted);
      mockManager.save.mockResolvedValue(
        makeMatchPlayer({ status: MatchPlayerStatus.REMOVED }),
      );
      mockManager.count.mockResolvedValue(12);
      mockMatchPlayerRepo.findOne.mockResolvedValue(
        makeMatchPlayer({ status: MatchPlayerStatus.REMOVED }),
      );

      const result = await service.removePlayer(
        MATCH_ID,
        USER_ID,
        OTHER_USER_ID,
      );

      expect(mockManager.save).toHaveBeenCalledTimes(2); // remove + promove
      expect(result.status).toBe(MatchPlayerStatus.REMOVED);
    });

    it('deve remover sem waitlist sem alterar match', async () => {
      mockManager.findOne
        .mockResolvedValueOnce(
          makeMatch({
            organizer_id: OTHER_USER_ID,
            status: MatchStatus.CONFIRMED,
          }),
        )
        .mockResolvedValueOnce(makeMatchPlayer())
        .mockResolvedValueOnce(null);
      mockManager.save.mockResolvedValue(makeMatchPlayer());
      mockManager.count.mockResolvedValue(12);
      mockMatchPlayerRepo.findOne.mockResolvedValue(
        makeMatchPlayer({ status: MatchPlayerStatus.REMOVED }),
      );

      await service.removePlayer(MATCH_ID, USER_ID, OTHER_USER_ID);

      expect(mockManager.update).not.toHaveBeenCalled();
    });

    it('deve lançar ForbiddenException se não é o organizador', async () => {
      mockManager.findOne.mockResolvedValueOnce(
        makeMatch({ organizer_id: OTHER_USER_ID }),
      );

      await expect(
        service.removePlayer(MATCH_ID, USER_ID, USER_ID),
      ).rejects.toThrow(ForbiddenException);
      expect(mockQr.rollbackTransaction).toHaveBeenCalled();
    });

    it('deve lançar BadRequestException se match está CANCELLED', async () => {
      mockManager.findOne.mockResolvedValueOnce(
        makeMatch({
          organizer_id: OTHER_USER_ID,
          status: MatchStatus.CANCELLED,
        }),
      );

      await expect(
        service.removePlayer(MATCH_ID, USER_ID, OTHER_USER_ID),
      ).rejects.toThrow(BadRequestException);
    });

    it('deve lançar NotFoundException se jogador não está inscrito', async () => {
      mockManager.findOne
        .mockResolvedValueOnce(makeMatch({ organizer_id: OTHER_USER_ID }))
        .mockResolvedValueOnce(null);

      await expect(
        service.removePlayer(MATCH_ID, USER_ID, OTHER_USER_ID),
      ).rejects.toThrow(NotFoundException);
      expect(mockQr.rollbackTransaction).toHaveBeenCalled();
    });

    it('deve reverter match para OPEN ao cair abaixo do quórum após remoção', async () => {
      mockManager.findOne
        .mockResolvedValueOnce(
          makeMatch({
            organizer_id: OTHER_USER_ID,
            status: MatchStatus.CONFIRMED,
          }),
        )
        .mockResolvedValueOnce(makeMatchPlayer())
        .mockResolvedValueOnce(null);
      mockManager.save.mockResolvedValue(makeMatchPlayer());
      mockManager.count.mockResolvedValue(10);
      mockMatchPlayerRepo.findOne.mockResolvedValue(makeMatchPlayer());

      await service.removePlayer(MATCH_ID, USER_ID, OTHER_USER_ID);

      expect(mockManager.update).toHaveBeenCalledWith(Match, MATCH_ID, {
        status: MatchStatus.OPEN,
      });
    });

    it('deve remover jogador WAITLIST sem promoção e sem verificar quórum', async () => {
      mockManager.findOne
        .mockResolvedValueOnce(makeMatch({ organizer_id: OTHER_USER_ID }))
        .mockResolvedValueOnce(
          makeMatchPlayer({ status: MatchPlayerStatus.WAITLIST, position: 1 }),
        );
      mockManager.save.mockResolvedValue(makeMatchPlayer());
      mockMatchPlayerRepo.findOne.mockResolvedValue(
        makeMatchPlayer({ status: MatchPlayerStatus.REMOVED }),
      );

      await service.removePlayer(MATCH_ID, USER_ID, OTHER_USER_ID);

      // WAITLIST removido: não chama promoteFirstFromWaitlist nem verifica quórum
      expect(mockManager.count).not.toHaveBeenCalled();
    });

    it('deve lançar BadRequestException se partida já aconteceu', async () => {
      mockManager.findOne.mockResolvedValueOnce(
        makeMatch({
          organizer_id: OTHER_USER_ID,
          scheduled_at: new Date(Date.now() - 60 * 60 * 1000),
        }),
      );

      await expect(
        service.removePlayer(MATCH_ID, USER_ID, OTHER_USER_ID),
      ).rejects.toThrow(BadRequestException);
      expect(mockQr.rollbackTransaction).toHaveBeenCalled();
    });
  });

  describe('promotePlayer', () => {
    it('deve promover WAITLIST→CONFIRMED e transitar match OPEN→CONFIRMED', async () => {
      const waitlistMp = makeMatchPlayer({
        status: MatchPlayerStatus.WAITLIST,
        position: 1,
      });
      mockManager.findOne
        .mockResolvedValueOnce(
          makeMatch({ organizer_id: OTHER_USER_ID, status: MatchStatus.OPEN }),
        )
        .mockResolvedValueOnce(waitlistMp);
      mockManager.save.mockResolvedValue(
        makeMatchPlayer({ status: MatchPlayerStatus.CONFIRMED }),
      );
      mockManager.count.mockResolvedValue(12);
      mockMatchPlayerRepo.findOne.mockResolvedValue(
        makeMatchPlayer({ status: MatchPlayerStatus.CONFIRMED }),
      );

      const result = await service.promotePlayer(
        MATCH_ID,
        USER_ID,
        OTHER_USER_ID,
      );

      expect(mockManager.update).toHaveBeenCalledWith(Match, MATCH_ID, {
        status: MatchStatus.CONFIRMED,
      });
      expect(result.status).toBe(MatchPlayerStatus.CONFIRMED);
      // Jogador promovido manualmente é notificado
      expect(notificationsService.sendPush).toHaveBeenCalledWith(
        [USER_ID],
        'Vaga confirmada! 🎉',
        expect.any(String),
        { matchId: MATCH_ID },
      );
    });

    it('não deve chamar rollback se o reload falhar após o commit', async () => {
      mockManager.findOne
        .mockResolvedValueOnce(
          makeMatch({ organizer_id: OTHER_USER_ID, status: MatchStatus.OPEN }),
        )
        .mockResolvedValueOnce(
          makeMatchPlayer({ status: MatchPlayerStatus.WAITLIST, position: 1 }),
        );
      mockManager.count.mockResolvedValue(8);
      mockMatchPlayerRepo.findOne.mockRejectedValue(new Error('db down'));

      await expect(
        service.promotePlayer(MATCH_ID, USER_ID, OTHER_USER_ID),
      ).rejects.toThrow('db down');
      expect(mockQr.commitTransaction).toHaveBeenCalled();
      expect(mockQr.rollbackTransaction).not.toHaveBeenCalled();
      expect(mockQr.release).toHaveBeenCalled();
    });

    it('deve lançar BadRequestException se jogador já está CONFIRMED', async () => {
      mockManager.findOne
        .mockResolvedValueOnce(makeMatch({ organizer_id: OTHER_USER_ID }))
        .mockResolvedValueOnce(
          makeMatchPlayer({ status: MatchPlayerStatus.CONFIRMED }),
        );

      await expect(
        service.promotePlayer(MATCH_ID, USER_ID, OTHER_USER_ID),
      ).rejects.toThrow(BadRequestException);
      expect(mockQr.rollbackTransaction).toHaveBeenCalled();
    });

    it('deve lançar BadRequestException se jogador está CANCELLED', async () => {
      mockManager.findOne
        .mockResolvedValueOnce(makeMatch({ organizer_id: OTHER_USER_ID }))
        .mockResolvedValueOnce(
          makeMatchPlayer({ status: MatchPlayerStatus.CANCELLED }),
        );

      await expect(
        service.promotePlayer(MATCH_ID, USER_ID, OTHER_USER_ID),
      ).rejects.toThrow(BadRequestException);
    });

    it('deve lançar ForbiddenException se não é o organizador', async () => {
      mockManager.findOne.mockResolvedValueOnce(
        makeMatch({ organizer_id: OTHER_USER_ID }),
      );

      await expect(
        service.promotePlayer(MATCH_ID, USER_ID, USER_ID),
      ).rejects.toThrow(ForbiddenException);
    });

    it('deve promover sem transitar match quando abaixo do quórum mínimo', async () => {
      const waitlistMp = makeMatchPlayer({
        status: MatchPlayerStatus.WAITLIST,
        position: 1,
      });
      mockManager.findOne
        .mockResolvedValueOnce(
          makeMatch({ organizer_id: OTHER_USER_ID, status: MatchStatus.OPEN }),
        )
        .mockResolvedValueOnce(waitlistMp);
      mockManager.save.mockResolvedValue(
        makeMatchPlayer({ status: MatchPlayerStatus.CONFIRMED }),
      );
      mockManager.count.mockResolvedValue(8); // abaixo de min_players (12)
      mockMatchPlayerRepo.findOne.mockResolvedValue(
        makeMatchPlayer({ status: MatchPlayerStatus.CONFIRMED }),
      );

      await service.promotePlayer(MATCH_ID, USER_ID, OTHER_USER_ID);

      // Ainda abaixo do mínimo: match permanece OPEN, sem update
      expect(mockManager.update).not.toHaveBeenCalled();
    });

    it('deve lançar BadRequestException se partida já aconteceu', async () => {
      mockManager.findOne.mockResolvedValueOnce(
        makeMatch({
          organizer_id: OTHER_USER_ID,
          scheduled_at: new Date(Date.now() - 60 * 60 * 1000),
        }),
      );

      await expect(
        service.promotePlayer(MATCH_ID, USER_ID, OTHER_USER_ID),
      ).rejects.toThrow(BadRequestException);
      expect(mockQr.rollbackTransaction).toHaveBeenCalled();
    });
  });
});
