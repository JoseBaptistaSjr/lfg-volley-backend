import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { LessThan } from 'typeorm';
import { MatchLifecycleService } from './match-lifecycle.service';
import { Match } from '../../database/entities/match.entity';
import { MatchPlayer } from '../../database/entities/match-player.entity';
import { NotificationsService } from '../notifications/notifications.service';
import {
  MatchPlayerStatus,
  MatchStatus,
} from '../../common/types/enums/match.enums';

const NOW = new Date('2026-10-26T12:00:00Z');
const MATCH_ID = 'match-uuid-001';
const ORGANIZER_ID = 'organizer-uuid';

describe('MatchLifecycleService', () => {
  let service: MatchLifecycleService;

  // Manager da transação — mesmo padrão dos outros specs
  const mockQueryBuilder = {
    update: jest.fn().mockReturnThis(),
    set: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    execute: jest.fn(),
  };
  const mockManager = {
    findOne: jest.fn(),
    find: jest.fn(),
    update: jest.fn(),
    createQueryBuilder: jest.fn(() => mockQueryBuilder),
  };
  const mockMatchRepo = {
    find: jest.fn(),
    update: jest.fn(),
    manager: {
      transaction: jest.fn(
        (cb: (manager: typeof mockManager) => Promise<unknown>) =>
          cb(mockManager),
      ),
    },
  };
  const mockNotifications = { sendPush: jest.fn() };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MatchLifecycleService,
        { provide: getRepositoryToken(Match), useValue: mockMatchRepo },
        { provide: NotificationsService, useValue: mockNotifications },
      ],
    }).compile();

    service = module.get(MatchLifecycleService);
  });

  afterEach(() => jest.clearAllMocks());

  describe('expireUnconfirmed', () => {
    it('deve cancelar partida OPEN com prazo vencido e notificar jogadores e organizador', async () => {
      mockMatchRepo.find.mockResolvedValue([{ id: MATCH_ID }]);
      mockManager.findOne.mockResolvedValue({
        id: MATCH_ID,
        status: MatchStatus.OPEN,
        organizer_id: ORGANIZER_ID,
        title: null,
        location_name: 'Quadra',
      });
      mockManager.find.mockResolvedValue([
        { user_id: 'user-a' },
        { user_id: 'user-b' },
      ]);

      const expired = await service.expireUnconfirmed(NOW);

      expect(expired).toBe(1);
      expect(mockMatchRepo.find).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            status: MatchStatus.OPEN,
            confirmation_deadline: LessThan(NOW),
          },
        }),
      );
      expect(mockManager.update).toHaveBeenCalledWith(Match, MATCH_ID, {
        status: MatchStatus.CANCELLED,
      });
      expect(mockQueryBuilder.update).toHaveBeenCalledWith(MatchPlayer);
      expect(mockQueryBuilder.set).toHaveBeenCalledWith({
        status: MatchPlayerStatus.CANCELLED,
        position: null,
      });
      expect(mockNotifications.sendPush).toHaveBeenCalledWith(
        ['user-a', 'user-b', ORGANIZER_ID],
        'Partida cancelada',
        expect.stringContaining('Quadra'),
        { matchId: MATCH_ID },
      );
    });

    it('não deve cancelar se a partida atingiu quórum após a busca (re-checagem sob lock)', async () => {
      mockMatchRepo.find.mockResolvedValue([{ id: MATCH_ID }]);
      mockManager.findOne.mockResolvedValue({
        id: MATCH_ID,
        status: MatchStatus.CONFIRMED,
      });

      const expired = await service.expireUnconfirmed(NOW);

      expect(expired).toBe(0);
      expect(mockManager.update).not.toHaveBeenCalled();
      expect(mockNotifications.sendPush).not.toHaveBeenCalled();
    });

    it('deve retornar 0 quando não há partidas vencidas', async () => {
      mockMatchRepo.find.mockResolvedValue([]);

      await expect(service.expireUnconfirmed(NOW)).resolves.toBe(0);
      expect(mockMatchRepo.manager.transaction).not.toHaveBeenCalled();
    });
  });

  describe('closeFinished', () => {
    it('deve mover partidas CONFIRMED passadas para CLOSED', async () => {
      mockMatchRepo.update.mockResolvedValue({ affected: 3 });

      const closed = await service.closeFinished(NOW);

      expect(closed).toBe(3);
      expect(mockMatchRepo.update).toHaveBeenCalledWith(
        { status: MatchStatus.CONFIRMED, scheduled_at: LessThan(NOW) },
        { status: MatchStatus.CLOSED },
      );
    });
  });

  describe('runLifecycle', () => {
    it('não deve propagar erro do job', async () => {
      mockMatchRepo.find.mockRejectedValue(new Error('db down'));

      await expect(service.runLifecycle()).resolves.toBeUndefined();
    });
  });
});
