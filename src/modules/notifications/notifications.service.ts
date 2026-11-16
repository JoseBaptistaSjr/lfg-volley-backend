import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { plainToInstance } from 'class-transformer';
import { PushToken } from '../../database/entities/push-token.entity';
import { RegisterTokenDto } from './dto/register-token.dto';
import { PushTokenResponseDto } from './dto/push-token-response.dto';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const EXPO_MAX_BATCH_SIZE = 100;

// Ticket retornado pela Expo Push API para cada mensagem enviada.
interface ExpoPushTicket {
  status: 'ok' | 'error';
  details?: { error?: string };
}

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
        where: { user: { id: In([...new Set(userIds)]) }, active: true },
        select: ['token'],
      });

      // O mesmo token pode estar ativo em mais de um registro — enviar uma vez
      const uniqueTokens = [...new Set(tokens.map((pt) => pt.token))];
      if (uniqueTokens.length === 0) return;

      // Expo aceita no máximo 100 mensagens por request
      for (let i = 0; i < uniqueTokens.length; i += EXPO_MAX_BATCH_SIZE) {
        await this.sendBatch(
          uniqueTokens.slice(i, i + EXPO_MAX_BATCH_SIZE),
          title,
          body,
          data,
        );
      }
    } catch (error) {
      // Push é best-effort: logar e ignorar — nunca propagar para o chamador
      this.logger.error(
        `Falha ao enviar push para ${userIds.length} usuário(s): ${(error as Error).message}`,
      );
    }
  }

  // Envia um lote à Expo Push API e desativa tokens que a Expo reportar como
  // DeviceNotRegistered (app desinstalado ou permissão revogada).
  // Os tickets voltam na mesma ordem das mensagens enviadas.
  private async sendBatch(
    tokens: string[],
    title: string,
    body: string,
    data?: Record<string, string>,
  ): Promise<void> {
    const messages = tokens.map((to) => ({
      to,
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

    const response = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify(messages),
    });

    if (!response.ok) {
      this.logger.warn(
        `Expo Push API retornou status ${response.status} para ${tokens.length} token(s)`,
      );
      return;
    }

    const payload = (await response.json()) as { data?: ExpoPushTicket[] };
    const deadTokens = (payload.data ?? [])
      .map((ticket, index) =>
        ticket.status === 'error' &&
        ticket.details?.error === 'DeviceNotRegistered'
          ? tokens[index]
          : null,
      )
      .filter((token): token is string => token !== null);

    if (deadTokens.length > 0) {
      await this.pushTokenRepository.update(
        { token: In(deadTokens) },
        { active: false },
      );
      this.logger.log(
        `${deadTokens.length} push token(s) desativado(s) — DeviceNotRegistered`,
      );
    }
  }
}
