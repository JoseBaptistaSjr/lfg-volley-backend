import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { plainToInstance } from 'class-transformer';
import { Alert } from '../../database/entities/alert.entity';
import { NotificationsService } from '../notifications/notifications.service';
import { CreateAlertDto } from './dto/create-alert.dto';
import { UpdateAlertDto } from './dto/update-alert.dto';
import { AlertResponseDto } from './dto/alert-response.dto';

// Número máximo de alertas por usuário (ativos ou inativos).
const MAX_ALERTS_PER_USER = 5;

@Injectable()
export class AlertsService {
  private readonly logger = new Logger(AlertsService.name);

  constructor(
    @InjectRepository(Alert)
    private readonly alertRepository: Repository<Alert>,
    private readonly notificationsService: NotificationsService,
  ) {}

  private toDto(alert: Alert): AlertResponseDto {
    return plainToInstance(AlertResponseDto, alert, {
      excludeExtraneousValues: true,
    });
  }

  // Cria um novo alerta geoespacial para o usuário.
  // Limite de MAX_ALERTS_PER_USER alertas por usuário (ativos ou inativos).
  async create(userId: string, dto: CreateAlertDto): Promise<AlertResponseDto> {
    const count = await this.alertRepository.count({
      where: { user: { id: userId } },
    });

    if (count >= MAX_ALERTS_PER_USER) {
      throw new BadRequestException(
        `Limite de ${MAX_ALERTS_PER_USER} alertas atingido`,
      );
    }

    const alert = this.alertRepository.create({
      user: { id: userId },
      latitude: dto.latitude,
      longitude: dto.longitude,
      radius_km: dto.radius_km ?? 10,
      active: true,
    });

    const saved = await this.alertRepository.save(alert);
    return this.toDto(saved);
  }

  // Lista todos os alertas do usuário, do mais recente ao mais antigo.
  async findByUser(userId: string): Promise<AlertResponseDto[]> {
    const alerts = await this.alertRepository.find({
      where: { user: { id: userId } },
      order: { created_at: 'DESC' },
    });

    return alerts.map((a) => this.toDto(a));
  }

  // Atualiza campos do alerta. Apenas o dono pode atualizar.
  // Enviar active: false para desativar — sem endpoint separado de deactivate.
  async update(
    alertId: string,
    userId: string,
    dto: UpdateAlertDto,
  ): Promise<AlertResponseDto> {
    const alert = await this.alertRepository.findOne({
      where: { id: alertId },
    });

    if (!alert) {
      throw new NotFoundException('Alerta não encontrado');
    }

    if (alert.user_id !== userId) {
      throw new ForbiddenException('Apenas o dono pode atualizar este alerta');
    }

    Object.assign(alert, dto);
    const saved = await this.alertRepository.save(alert);
    return this.toDto(saved);
  }

  // Remove permanentemente o alerta. Apenas o dono pode deletar.
  async delete(alertId: string, userId: string): Promise<void> {
    const alert = await this.alertRepository.findOne({
      where: { id: alertId },
    });

    if (!alert) {
      throw new NotFoundException('Alerta não encontrado');
    }

    if (alert.user_id !== userId) {
      throw new ForbiddenException('Apenas o dono pode deletar este alerta');
    }

    // Hard delete — sem soft delete na V1
    await this.alertRepository.remove(alert);
  }

  // Dispara push para usuários com alertas ativos na área da partida criada.
  // Fire-and-forget: NUNCA lança exception. Erros são logados e ignorados.
  // Chamado pelo MatchesService.create após salvar a partida.
  async triggerForMatch(
    matchId: string,
    latitude: number,
    longitude: number,
    title: string | null | undefined,
    organizerId: string,
  ): Promise<void> {
    try {
      // ST_MakePoint(longitude, latitude) — longitude PRIMEIRO (padrão do projeto)
      // radius_km * 1000: converte km → metros para ST_DWithin com geography
      const rows: Array<{ user_id: string }> =
        await this.alertRepository.manager.query(
          `SELECT DISTINCT user_id
           FROM alerts
           WHERE active = true
             AND user_id != $1
             AND ST_DWithin(
               ST_MakePoint(longitude, latitude)::geography,
               ST_MakePoint($2, $3)::geography,
               radius_km * 1000
             )`,
          [organizerId, longitude, latitude],
        );

      if (rows.length === 0) return;

      const userIds = rows.map((r) => r.user_id);

      this.logger.log(
        `Disparando push de alerta para ${userIds.length} usuário(s) — partida ${matchId}`,
      );

      await this.notificationsService.sendPush(
        userIds,
        'Nova partida perto de você! 📍',
        title ?? 'Partida de vôlei',
        { matchId },
      );
    } catch (error) {
      // Alertas são best-effort — nunca propagar para o chamador
      this.logger.error(
        `Falha ao disparar alertas para a partida ${matchId}: ${(error as Error).message}`,
      );
    }
  }
}
