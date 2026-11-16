import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { NotFoundException } from '@nestjs/common';
import { In } from 'typeorm';
import { NotificationsService } from './notifications.service';
import { PushToken } from '../../database/entities/push-token.entity';

const USER_ID = 'user-uuid-001';
const DEVICE_ID = 'device-001';
const TOKEN = 'ExponentPushToken[xxxxxx]';

const makePushToken = (overrides: Partial<PushToken> = {}): PushToken =>
  ({
    id: 'pt-uuid-001',
    user_id: USER_ID,
    user: { id: USER_ID } as never,
    token: TOKEN,
    device_id: DEVICE_ID,
    active: true,
    created_at: new Date(),
    updated_at: new Date(),
    ...overrides,
  }) as PushToken;

describe('NotificationsService', () => {
  let service: NotificationsService;

  const mockRepo = {
    findOne: jest.fn(),
    find: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
    update: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotificationsService,
        { provide: getRepositoryToken(PushToken), useValue: mockRepo },
      ],
    }).compile();

    service = module.get<NotificationsService>(NotificationsService);
  });

  afterEach(() => jest.clearAllMocks());

  describe('registerToken', () => {
    it('deve criar novo token se não existe para o dispositivo', async () => {
      mockRepo.findOne.mockResolvedValue(null);
      const newToken = makePushToken();
      mockRepo.create.mockReturnValue(newToken);
      mockRepo.save.mockResolvedValue(newToken);

      const result = await service.registerToken(USER_ID, {
        token: TOKEN,
        device_id: DEVICE_ID,
      });

      expect(mockRepo.create).toHaveBeenCalled();
      expect(mockRepo.save).toHaveBeenCalled();
      expect(result.token).toBe(TOKEN);
      expect(result.active).toBe(true);
    });

    it('deve atualizar token e reativar se já existe para o dispositivo', async () => {
      const existing = makePushToken({ token: 'old-token', active: false });
      mockRepo.findOne.mockResolvedValue(existing);
      mockRepo.save.mockResolvedValue({
        ...existing,
        token: TOKEN,
        active: true,
      });

      const result = await service.registerToken(USER_ID, {
        token: TOKEN,
        device_id: DEVICE_ID,
      });

      expect(mockRepo.create).not.toHaveBeenCalled();
      expect(mockRepo.save).toHaveBeenCalled();
      expect(result.token).toBe(TOKEN);
      expect(result.active).toBe(true);
    });
  });

  describe('deactivateToken', () => {
    it('deve desativar token existente', async () => {
      const pt = makePushToken({ active: true });
      mockRepo.findOne.mockResolvedValue(pt);
      mockRepo.save.mockResolvedValue({ ...pt, active: false });

      await expect(
        service.deactivateToken(USER_ID, DEVICE_ID),
      ).resolves.toBeUndefined();

      expect(mockRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ active: false }),
      );
    });

    it('deve lançar NotFoundException se token não existe', async () => {
      mockRepo.findOne.mockResolvedValue(null);

      await expect(service.deactivateToken(USER_ID, DEVICE_ID)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('sendPush', () => {
    let fetchSpy: jest.SpyInstance;

    beforeEach(() => {
      fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ data: [] }),
      } as unknown as Response);
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('deve enviar push para todos os tokens ativos dos usuários', async () => {
      mockRepo.find.mockResolvedValue([
        makePushToken({ token: 'ExponentPushToken[AAA]' }),
        makePushToken({ token: 'ExponentPushToken[BBB]' }),
      ]);

      await service.sendPush([USER_ID], 'Título', 'Mensagem');

      expect(fetchSpy).toHaveBeenCalledWith(
        'https://exp.host/--/api/v2/push/send',
        expect.objectContaining({ method: 'POST' }),
      );
    });

    it('deve retornar silenciosamente se não há tokens ativos', async () => {
      mockRepo.find.mockResolvedValue([]);

      await expect(
        service.sendPush([USER_ID], 'Título', 'Mensagem'),
      ).resolves.toBeUndefined();

      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('deve retornar silenciosamente se userIds está vazio', async () => {
      await expect(
        service.sendPush([], 'Título', 'Mensagem'),
      ).resolves.toBeUndefined();

      expect(mockRepo.find).not.toHaveBeenCalled();
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('não deve lançar exception se fetch falhar', async () => {
      mockRepo.find.mockResolvedValue([makePushToken()]);
      fetchSpy.mockRejectedValue(new Error('Network error'));

      await expect(
        service.sendPush([USER_ID], 'Título', 'Mensagem'),
      ).resolves.toBeUndefined();
    });

    it('deve dividir o envio em lotes de 100 mensagens', async () => {
      mockRepo.find.mockResolvedValue(
        Array.from({ length: 150 }, (_, i) =>
          makePushToken({ token: `ExponentPushToken[${i}]` }),
        ),
      );

      await service.sendPush([USER_ID], 'Título', 'Mensagem');

      expect(fetchSpy).toHaveBeenCalledTimes(2);
      const firstBatch = JSON.parse(
        (fetchSpy.mock.calls[0] as [string, { body: string }])[1].body,
      ) as unknown[];
      expect(firstBatch).toHaveLength(100);
    });

    it('deve enviar uma única vez tokens duplicados', async () => {
      mockRepo.find.mockResolvedValue([makePushToken(), makePushToken()]);

      await service.sendPush([USER_ID], 'Título', 'Mensagem');

      const batch = JSON.parse(
        (fetchSpy.mock.calls[0] as [string, { body: string }])[1].body,
      ) as unknown[];
      expect(batch).toHaveLength(1);
    });

    it('deve desativar tokens reportados como DeviceNotRegistered', async () => {
      mockRepo.find.mockResolvedValue([
        makePushToken({ token: 'ExponentPushToken[OK]' }),
        makePushToken({ token: 'ExponentPushToken[DEAD]' }),
      ]);
      fetchSpy.mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            data: [
              { status: 'ok' },
              { status: 'error', details: { error: 'DeviceNotRegistered' } },
            ],
          }),
      } as unknown as Response);

      await service.sendPush([USER_ID], 'Título', 'Mensagem');

      expect(mockRepo.update).toHaveBeenCalledWith(
        { token: In(['ExponentPushToken[DEAD]']) },
        { active: false },
      );
    });

    it('não deve lançar exception se Expo API retornar status de erro', async () => {
      mockRepo.find.mockResolvedValue([makePushToken()]);
      fetchSpy.mockResolvedValue({ ok: false, status: 429 } as Response);

      await expect(
        service.sendPush([USER_ID], 'Título', 'Mensagem'),
      ).resolves.toBeUndefined();
    });
  });
});
