import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { plainToInstance } from 'class-transformer';
import { PushToken } from '../../database/entities/push-token.entity';
import { RegisterTokenDto } from './dto/register-token.dto';
import { PushTokenResponseDto } from './dto/push-token-response.dto';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @InjectRepository(PushToken)
    private readonly pushTokenRepository: Repository<PushToken>,
  ) {}

  // Registra ou atualiza um push token para o dispositivo do usuário.
  // Upsert por (user_id, device_id): se existe, atualiza token e ativa.
  async registerToken(
    userId: string,
    dto: RegisterTokenDto,
  ): Promise<PushTokenResponseDto> {
    let pushToken = await this.pushTokenRepository.findOne({
      where: { user: { id: userId }, device_id: dto.device_id },
    });

    if (pushToken) {
      pushToken.token = dto.token;
      pushToken.active = true;
    } else {
      pushToken = this.pushTokenRepository.create({
        user: { id: userId },
        token: dto.token,
        device_id: dto.device_id,
        active: true,
      });
    }

    const saved = await this.pushTokenRepository.save(pushToken);

    return plainToInstance(PushTokenResponseDto, saved, {
      excludeExtraneousValues: true,
    });
  }

  // Desativa o token do dispositivo informado.
  // Lança NotFoundException se o par (userId, deviceId) não existir.
  async deactivateToken(userId: string, deviceId: string): Promise<void> {
    const pushToken = await this.pushTokenRepository.findOne({
      where: { user: { id: userId }, device_id: deviceId },
    });

    if (!pushToken) {
      throw new NotFoundException('Token não encontrado para este dispositivo');
    }

    pushToken.active = false;
    await this.pushTokenRepository.save(pushToken);
  }

  // Envia push notification para uma lista de usuários.
  // Fire-and-forget: NUNCA lança exception. Erros são logados e ignorados.
  // Push é best-effort — falhas não afetam o fluxo de negócio.
  // EXPO_ACCESS_TOKEN é opcional: sem ele, rate limits mais baixos na Expo API.
  // Requer Node 18+ para fetch nativo (sem npm package).
  async sendPush(
    userIds: string[],
    title: string,
    body: string,
    data?: Record<string, string>,
  ): Promise<void> {
    if (userIds.length === 0) return;

    try {
      const tokens = await this.pushTokenRepository.find({
        where: { user: { id: In(userIds) }, active: true },
        select: ['token'],
      });

      if (tokens.length === 0) return;

      const messages = tokens.map((pt) => ({
        to: pt.token,
        title,
        body,
        ...(data ? { data } : {}),
      }));

      const headers: Record<string, string> = {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      };

      if (process.env.EXPO_ACCESS_TOKEN) {
        headers['Authorization'] = `Bearer ${process.env.EXPO_ACCESS_TOKEN}`;
      }

      const response = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers,
        body: JSON.stringify(messages),
      });

      if (!response.ok) {
        this.logger.warn(
          `Expo Push API retornou status ${response.status} para ${userIds.length} usuário(s)`,
        );
      }
    } catch (error) {
      // Push é best-effort: logar e ignorar — nunca propagar para o chamador
      this.logger.error(
        `Falha ao enviar push para ${userIds.length} usuário(s): ${(error as Error).message}`,
      );
    }
  }
}
