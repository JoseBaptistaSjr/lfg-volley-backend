import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { AlertsService } from './alerts.service';
import { Alert } from '../../database/entities/alert.entity';
import { NotificationsService } from '../notifications/notifications.service';

const USER_ID = 'user-uuid-001';
const OTHER_USER_ID = 'user-uuid-002';
const ALERT_ID = 'alert-uuid-001';

const makeAlert = (overrides: Partial<Alert> = {}): Alert =>
  ({
    id: ALERT_ID,
    user_id: USER_ID,
    user: { id: USER_ID } as never,
    latitude: -23.5614,
    longitude: -46.6564,
    radius_km: 10,
    active: true,
    created_at: new Date(),
    updated_at: new Date(),
    ...overrides,
  }) as Alert;

describe('AlertsService', () => {
  let service: AlertsService;

  const mockRepo = {
    count: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
    findOne: jest.fn(),
    find: jest.fn(),
    remove: jest.fn(),
    manager: {
      query: jest.fn(),
    },
  };

  const mockNotificationsService = {
    sendPush: jest.fn().mockResolvedValue(undefined),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AlertsService,
        { provide: getRepositoryToken(Alert), useValue: mockRepo },
        { provide: NotificationsService, useValue: mockNotificationsService },
      ],
    }).compile();

    service = module.get<AlertsService>(AlertsService);
  });

  afterEach(() => jest.clearAllMocks());

  describe('create', () => {
    it('deve criar alerta com radius_km padrão 10 se não informado', async () => {
      mockRepo.count.mockResolvedValue(0);
      const alert = makeAlert();
      mockRepo.create.mockReturnValue(alert);
      mockRepo.save.mockResolvedValue(alert);

      const result = await service.create(USER_ID, {
        latitude: -23.5614,
        longitude: -46.6564,
      });

      expect(mockRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ radius_km: 10 }),
      );
      expect(result.radius_km).toBe(10);
    });

    it('deve criar alerta com radius_km informado', async () => {
      mockRepo.count.mockResolvedValue(2);
      const alert = makeAlert({ radius_km: 25 });
      mockRepo.create.mockReturnValue(alert);
      mockRepo.save.mockResolvedValue(alert);

      const result = await service.create(USER_ID, {
        latitude: -23.5614,
        longitude: -46.6564,
        radius_km: 25,
      });

      expect(result.radius_km).toBe(25);
    });

    it('deve lançar BadRequestException se limite de alertas atingido', async () => {
      mockRepo.count.mockResolvedValue(5);

      await expect(
        service.create(USER_ID, { latitude: -23.5614, longitude: -46.6564 }),
      ).rejects.toThrow(BadRequestException);

      expect(mockRepo.create).not.toHaveBeenCalled();
    });
  });

  describe('findByUser', () => {
    it('deve retornar alertas do usuário ordenados por created_at DESC', async () => {
      mockRepo.find.mockResolvedValue([
        makeAlert(),
        makeAlert({ id: 'alert-uuid-002' }),
      ]);

      const result = await service.findByUser(USER_ID);

      expect(mockRepo.find).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { user: { id: USER_ID } },
          order: { created_at: 'DESC' },
        }),
      );
      expect(result).toHaveLength(2);
    });

    it('deve retornar array vazio se usuário não tem alertas', async () => {
      mockRepo.find.mockResolvedValue([]);

      const result = await service.findByUser(USER_ID);

      expect(result).toHaveLength(0);
    });
  });

  describe('update', () => {
    it('deve atualizar campos do alerta', async () => {
      const alert = makeAlert();
      mockRepo.findOne.mockResolvedValue(alert);
      mockRepo.save.mockResolvedValue({
        ...alert,
        radius_km: 20,
        active: false,
      });

      const result = await service.update(ALERT_ID, USER_ID, {
        radius_km: 20,
        active: false,
      });

      expect(mockRepo.save).toHaveBeenCalled();
      expect(result.radius_km).toBe(20);
      expect(result.active).toBe(false);
    });

    it('deve lançar NotFoundException se alerta não existe', async () => {
      mockRepo.findOne.mockResolvedValue(null);

      await expect(
        service.update(ALERT_ID, USER_ID, { radius_km: 20 }),
      ).rejects.toThrow(NotFoundException);
    });

    it('deve lançar ForbiddenException se não é o dono', async () => {
      mockRepo.findOne.mockResolvedValue(makeAlert({ user_id: OTHER_USER_ID }));

      await expect(
        service.update(ALERT_ID, USER_ID, { radius_km: 20 }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('delete', () => {
    it('deve deletar alerta do dono', async () => {
      const alert = makeAlert();
      mockRepo.findOne.mockResolvedValue(alert);
      mockRepo.remove.mockResolvedValue(alert);

      await expect(service.delete(ALERT_ID, USER_ID)).resolves.toBeUndefined();

      expect(mockRepo.remove).toHaveBeenCalledWith(alert);
    });

    it('deve lançar NotFoundException se alerta não existe', async () => {
      mockRepo.findOne.mockResolvedValue(null);

      await expect(service.delete(ALERT_ID, USER_ID)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('deve lançar ForbiddenException se não é o dono', async () => {
      mockRepo.findOne.mockResolvedValue(makeAlert({ user_id: OTHER_USER_ID }));

      await expect(service.delete(ALERT_ID, USER_ID)).rejects.toThrow(
        ForbiddenException,
      );

      expect(mockRepo.remove).not.toHaveBeenCalled();
    });
  });

  describe('triggerForMatch', () => {
    it('deve enviar push para usuários com alertas na área', async () => {
      mockRepo.manager.query.mockResolvedValue([
        { user_id: 'user-a' },
        { user_id: 'user-b' },
      ]);

      await service.triggerForMatch(
        'match-001',
        -23.5614,
        -46.6564,
        'Vôlei da quinta',
        'organizer-uuid',
      );

      expect(mockNotificationsService.sendPush).toHaveBeenCalledWith(
        ['user-a', 'user-b'],
        'Nova partida perto de você! 📍',
        'Vôlei da quinta',
        { matchId: 'match-001' },
      );
    });

    it('deve usar título padrão se title for null', async () => {
      mockRepo.manager.query.mockResolvedValue([{ user_id: 'user-a' }]);

      await service.triggerForMatch(
        'match-001',
        -23.5614,
        -46.6564,
        null,
        'organizer-uuid',
      );

      expect(mockNotificationsService.sendPush).toHaveBeenCalledWith(
        expect.any(Array),
        'Nova partida perto de você! 📍',
        'Partida de vôlei',
        { matchId: 'match-001' },
      );
    });

    it('deve retornar silenciosamente se não há alertas na área', async () => {
      mockRepo.manager.query.mockResolvedValue([]);

      await expect(
        service.triggerForMatch(
          'match-001',
          -23.5614,
          -46.6564,
          'Título',
          'org-id',
        ),
      ).resolves.toBeUndefined();

      expect(mockNotificationsService.sendPush).not.toHaveBeenCalled();
    });

    it('não deve lançar exception se a query falhar', async () => {
      mockRepo.manager.query.mockRejectedValue(new Error('DB error'));

      await expect(
        service.triggerForMatch(
          'match-001',
          -23.5614,
          -46.6564,
          'Título',
          'org-id',
        ),
      ).resolves.toBeUndefined();
    });

    it('não deve lançar exception se sendPush falhar', async () => {
      mockRepo.manager.query.mockResolvedValue([{ user_id: 'user-a' }]);
      mockNotificationsService.sendPush.mockRejectedValueOnce(
        new Error('Push error'),
      );

      await expect(
        service.triggerForMatch(
          'match-001',
          -23.5614,
          -46.6564,
          'Título',
          'org-id',
        ),
      ).resolves.toBeUndefined();
    });
  });
});
