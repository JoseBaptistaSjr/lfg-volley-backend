import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import * as Sentry from '@sentry/nestjs';
import { InjectRepository } from '@nestjs/typeorm';
import { In, LessThan, Repository } from 'typeorm';
import { Match } from '../../database/entities/match.entity';
import { MatchPlayer } from '../../database/entities/match-player.entity';
import {
  MatchPlayerStatus,
  MatchStatus,
} from '../../common/types/enums/match.enums';
import { NotificationsService } from '../notifications/notifications.service';

// Transições automáticas de status baseadas no tempo:
// - OPEN com confirmation_deadline vencido → CANCELLED (quórum não atingido)
// - CONFIRMED com scheduled_at no passado → CLOSED (partida aconteceu)
// CLOSED é o status que habilita o ciclo de avaliações e as estatísticas.
@Injectable()
export class MatchLifecycleService {
  private readonly logger = new Logger(MatchLifecycleService.name);

  constructor(
    @InjectRepository(Match)
    private readonly matchRepository: Repository<Match>,
    private readonly notificationsService: NotificationsService,
  ) {}

  @Cron(CronExpression.EVERY_5_MINUTES)
  async runLifecycle(): Promise<void> {
    try {
      await this.expireUnconfirmed();
      await this.closeFinished();
    } catch (error) {
      // Job periódico — erro é logado e a próxima execução tenta de novo
      this.logger.error(
        `Falha no ciclo de vida das partidas: ${(error as Error).message}`,
      );
      // Fora de uma requisição, este erro não passa pelo exception filter
      Sentry.captureException(error);
    }
  }

  // Cancela partidas OPEN cujo prazo de confirmação venceu sem quórum.
  // Cada partida é tratada em transação própria com lock pessimista — o mesmo
  // lock usado por join/leave, evitando corrida com um jogador entrando agora.
  async expireUnconfirmed(now: Date = new Date()): Promise<number> {
    const candidates = await this.matchRepository.find({
      where: {
        status: MatchStatus.OPEN,
        confirmation_deadline: LessThan(now),
      },
      select: ['id'],
    });

    let expired = 0;

    for (const { id } of candidates) {
      const result = await this.matchRepository.manager.transaction(
        async (manager) => {
          const match = await manager.findOne(Match, {
            where: { id },
            lock: { mode: 'pessimistic_write' },
          });

          // Re-checagem sob lock: pode ter atingido quórum desde a busca
          if (!match || match.status !== MatchStatus.OPEN) return null;

          const players = await manager.find(MatchPlayer, {
            where: {
              match: { id },
              status: In([
                MatchPlayerStatus.CONFIRMED,
                MatchPlayerStatus.WAITLIST,
              ]),
            },
          });

          await manager.update(Match, id, { status: MatchStatus.CANCELLED });
          await manager
            .createQueryBuilder()
            .update(MatchPlayer)
            .set({ status: MatchPlayerStatus.CANCELLED, position: null })
            .where('match_id = :id AND status IN (:...statuses)', {
              id,
              statuses: [
                MatchPlayerStatus.CONFIRMED,
                MatchPlayerStatus.WAITLIST,
              ],
            })
            .execute();

          return { match, userIds: players.map((mp) => mp.user_id) };
        },
      );

      if (!result) continue;
      expired++;

      // Push pós-commit para jogadores e organizador
      void this.notificationsService.sendPush(
        [...result.userIds, result.match.organizer_id],
        'Partida cancelada',
        `A partida ${result.match.title ?? result.match.location_name} não atingiu o mínimo de jogadores`,
        { matchId: id },
      );
    }

    if (expired > 0) {
      this.logger.log(`${expired} partida(s) cancelada(s) por falta de quórum`);
    }

    return expired;
  }

  // Encerra partidas CONFIRMED cujo horário já passou.
  // Update em lote: não há efeitos colaterais por partida.
  async closeFinished(now: Date = new Date()): Promise<number> {
    const result = await this.matchRepository.update(
      { status: MatchStatus.CONFIRMED, scheduled_at: LessThan(now) },
      { status: MatchStatus.CLOSED },
    );

    const closed = result.affected ?? 0;
    if (closed > 0) {
      this.logger.log(`${closed} partida(s) encerrada(s) — status → CLOSED`);
    }

    return closed;
  }
}
