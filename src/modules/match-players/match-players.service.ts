import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { plainToInstance } from 'class-transformer';
import { MatchPlayer } from '../../database/entities/match-player.entity';
import { Match } from '../../database/entities/match.entity';
import { User } from '../../database/entities/user.entity';
import {
  MatchPlayerStatus,
  MatchStatus,
  PaymentStatus,
} from '../../common/types/enums/match.enums';
import { MatchPlayerResponseDto } from './dto/match-player-response.dto';
import { NotificationsService } from '../notifications/notifications.service';

@Injectable()
export class MatchPlayersService {
  private readonly logger = new Logger(MatchPlayersService.name);

  constructor(
    @InjectRepository(MatchPlayer)
    private readonly matchPlayerRepository: Repository<MatchPlayer>,
    @InjectRepository(Match)
    private readonly matchRepository: Repository<Match>,
    private readonly dataSource: DataSource,
    private readonly notificationsService: NotificationsService,
  ) {}

  private toDto(mp: MatchPlayer): MatchPlayerResponseDto {
    return plainToInstance(MatchPlayerResponseDto, mp, {
      excludeExtraneousValues: true,
    });
  }

  // Retorna o user_id do jogador promovido, ou null se waitlist vazia.
  // Alterado de Promise<boolean> para permitir notificações ao promovido.
  private async promoteFirstFromWaitlist(
    matchId: string,
    manager: EntityManager,
  ): Promise<string | null> {
    const next = await manager.findOne(MatchPlayer, {
      where: {
        match: { id: matchId },
        status: MatchPlayerStatus.WAITLIST,
      },
      order: { position: 'ASC' },
    });

    if (!next) return null;

    next.status = MatchPlayerStatus.CONFIRMED;
    next.position = null;
    await manager.save(MatchPlayer, next);

    this.logger.log(
      `Jogador ${next.user_id} promovido da waitlist na partida ${matchId}`,
    );

    return next.user_id;
  }

  // Entra em uma partida. Se há vagas → CONFIRMED. Se lotado → WAITLIST.
  // Se o usuário já entrou e saiu (CANCELLED/REMOVED) → reativa o registro.
  // Lock pessimista serializa joins concorrentes evitando ultrapassar max_players.
  async join(matchId: string, userId: string): Promise<MatchPlayerResponseDto> {
    const qr = this.dataSource.createQueryRunner();
    await qr.connect();
    await qr.startTransaction();

    try {
      // Lock pessimista: serializa joins concorrentes
      const match = await qr.manager.findOne(Match, {
        where: { id: matchId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!match) {
        throw new NotFoundException('Partida não encontrada');
      }

      // Verificação temporal: antes de qualquer outro check de status
      if (match.scheduled_at < new Date()) {
        throw new BadRequestException('Partida já aconteceu');
      }

      if (
        match.status !== MatchStatus.OPEN &&
        match.status !== MatchStatus.CONFIRMED
      ) {
        throw new BadRequestException(
          'Não é possível entrar em partida com status ' + match.status,
        );
      }

      // Verificar se já existe registro para este par (match, user)
      const existing = await qr.manager.findOne(MatchPlayer, {
        where: { match: { id: matchId }, user: { id: userId } },
      });

      if (
        existing?.status === MatchPlayerStatus.CONFIRMED ||
        existing?.status === MatchPlayerStatus.WAITLIST
      ) {
        throw new ConflictException('Você já está inscrito nesta partida');
      }

      // Registro REMOVED (ou CANCELLED) é reativado abaixo — remover não bane.
      // Remoção pelo organizador é pontual; o jogador pode reentrar livremente.
      // Banimento explícito do perfil será tratado por feature futura de bloqueio
      // por organizador, não como efeito colateral implícito da remoção.

      // Contar confirmados ANTES de salvar para decidir status
      const confirmedCount = await qr.manager.count(MatchPlayer, {
        where: {
          match: { id: matchId },
          status: MatchPlayerStatus.CONFIRMED,
        },
      });

      let newStatus: MatchPlayerStatus;
      let newPosition: number | null;

      if (confirmedCount < match.max_players) {
        newStatus = MatchPlayerStatus.CONFIRMED;
        newPosition = null;
      } else {
        newStatus = MatchPlayerStatus.WAITLIST;
        // Próxima posição na fila: COALESCE(MAX(position), 0) + 1
        // qr.manager.query retorna array de objetos com valores como string
        const result: Array<{ next: string }> = await qr.manager.query(
          `SELECT COALESCE(MAX(position), 0) + 1 AS next
           FROM match_players
           WHERE match_id = $1 AND status = $2`,
          [matchId, MatchPlayerStatus.WAITLIST],
        );
        newPosition = parseInt(result[0].next, 10);
      }

      let matchPlayer: MatchPlayer;

      if (existing) {
        // Reativar registro existente (era CANCELLED ou REMOVED)
        existing.status = newStatus;
        existing.position = newPosition;
        existing.payment_status = PaymentStatus.PENDING;
        matchPlayer = await qr.manager.save(MatchPlayer, existing);
      } else {
        // Criar novo registro
        const created = qr.manager.create(MatchPlayer, {
          match: { id: matchId },
          user: { id: userId },
          status: newStatus,
          position: newPosition,
          payment_status: PaymentStatus.PENDING,
        });
        matchPlayer = await qr.manager.save(MatchPlayer, created);
      }

      // Se novo confirmado atinge quórum mínimo e partida ainda é OPEN → CONFIRMED
      if (
        newStatus === MatchPlayerStatus.CONFIRMED &&
        confirmedCount + 1 >= match.min_players &&
        match.status === MatchStatus.OPEN
      ) {
        await qr.manager.update(Match, matchId, {
          status: MatchStatus.CONFIRMED,
        });
        this.logger.log(
          `Partida ${matchId} atingiu quórum mínimo — status → CONFIRMED`,
        );
      }

      await qr.commitTransaction();

      // Push pós-commit: OPEN → CONFIRMED (quórum atingido)
      // Fire-and-forget: void suprime aviso de Promise ignorada
      if (
        newStatus === MatchPlayerStatus.CONFIRMED &&
        confirmedCount + 1 >= match.min_players &&
        match.status === MatchStatus.OPEN
      ) {
        const confirmedPlayers = await this.matchPlayerRepository.find({
          where: {
            match: { id: matchId },
            status: MatchPlayerStatus.CONFIRMED,
          },
          select: ['user_id'],
        });

        const notifyIds = confirmedPlayers
          .map((mp) => mp.user_id)
          .filter((id) => id !== userId);

        void this.notificationsService.sendPush(
          notifyIds,
          'Partida confirmada! 🏐',
          `Quórum atingido para ${match.title ?? match.location_name}`,
          { matchId },
        );
      }

      // Recarregar com relação do usuário para popular o DTO
      const withUser = await this.matchPlayerRepository.findOne({
        where: { id: matchPlayer.id },
        relations: ['user'],
      });

      return this.toDto(withUser!);
    } catch (error) {
      await qr.rollbackTransaction();
      throw error;
    } finally {
      await qr.release();
    }
  }

  // Sai de uma partida.
  // WAITLIST: marca CANCELLED, sem promoção, sem verificação de quórum.
  // CONFIRMED: marca CANCELLED, promove primeiro WAITLIST se existir,
  //            verifica quórum mínimo e reverte match para OPEN se necessário.
  async leave(
    matchId: string,
    userId: string,
  ): Promise<MatchPlayerResponseDto> {
    const qr = this.dataSource.createQueryRunner();
    await qr.connect();
    await qr.startTransaction();

    // Armazena o id para reload fora da transação — evita rollback em transação
    // já commitada caso o findOne de reload falhe após o commit.
    let savedMatchPlayerId = '';

    try {
      // Lock pessimista: serializa leaves concorrentes
      const match = await qr.manager.findOne(Match, {
        where: { id: matchId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!match) {
        throw new NotFoundException('Partida não encontrada');
      }

      // Verificação temporal: antes de qualquer outro check de status
      if (match.scheduled_at < new Date()) {
        throw new BadRequestException('Partida já aconteceu');
      }

      if (
        match.status === MatchStatus.CANCELLED ||
        match.status === MatchStatus.CLOSED
      ) {
        throw new BadRequestException(
          'Não é possível sair de partida com status ' + match.status,
        );
      }

      const matchPlayer = await qr.manager.findOne(MatchPlayer, {
        where: {
          match: { id: matchId },
          user: { id: userId },
          status: In([MatchPlayerStatus.CONFIRMED, MatchPlayerStatus.WAITLIST]),
        },
        relations: ['user'],
      });

      if (!matchPlayer) {
        throw new NotFoundException('Você não está inscrito nesta partida');
      }

      const wasConfirmed = matchPlayer.status === MatchPlayerStatus.CONFIRMED;
      matchPlayer.status = MatchPlayerStatus.CANCELLED;
      matchPlayer.position = null;
      await qr.manager.save(MatchPlayer, matchPlayer);
      savedMatchPlayerId = matchPlayer.id;

      // Hoistados para uso no push pós-commit (fora do if(wasConfirmed))
      let promotedUserId: string | null = null;
      let confirmedAfter = 0;

      if (wasConfirmed) {
        // Verificar prazo de cancelamento sem penalidade (só para CONFIRMED)
        // WAITLIST: saída sempre sem furo, independente do prazo
        const deadline = new Date(
          match.scheduled_at.getTime() -
            match.cancel_deadline_hours * 60 * 60 * 1000,
        );

        // Se cancel_deadline_hours = 0: deadline === scheduled_at.
        // Como scheduled_at > now (verificado acima), now < deadline → sem furo.
        if (new Date() > deadline) {
          // Fora do prazo: incremento atômico evita race condition
          await qr.manager.increment(User, { id: userId }, 'no_show_count', 1);
          this.logger.log(
            `No-show registrado: usuário ${userId} cancelou fora do prazo na partida ${matchId}`,
          );
        }

        promotedUserId = await this.promoteFirstFromWaitlist(
          matchId,
          qr.manager,
        );

        // Contar CONFIRMED após possível promoção
        confirmedAfter = await qr.manager.count(MatchPlayer, {
          where: {
            match: { id: matchId },
            status: MatchPlayerStatus.CONFIRMED,
          },
        });

        // Se caiu abaixo do mínimo e partida estava CONFIRMED → OPEN
        if (
          confirmedAfter < match.min_players &&
          match.status === MatchStatus.CONFIRMED
        ) {
          await qr.manager.update(Match, matchId, {
            status: MatchStatus.OPEN,
          });
          this.logger.log(
            `Partida ${matchId} abaixo do quórum mínimo — status → OPEN`,
          );
        }
      }

      await qr.commitTransaction();

      // Push pós-commit: promoção da waitlist
      if (promotedUserId) {
        void this.notificationsService.sendPush(
          [promotedUserId],
          'Vaga confirmada! 🎉',
          `Você foi promovido na partida ${match.title ?? match.location_name}`,
          { matchId },
        );
      }

      // Push pós-commit: quórum perdido (CONFIRMED → OPEN)
      // find() em try/catch próprio: se falhar após commit, não aciona rollback
      // na transação já finalizada nem oculta o erro real ao cliente.
      if (
        confirmedAfter < match.min_players &&
        match.status === MatchStatus.CONFIRMED
      ) {
        try {
          const remainingConfirmed = await this.matchPlayerRepository.find({
            where: {
              match: { id: matchId },
              status: MatchPlayerStatus.CONFIRMED,
            },
            select: ['user_id'],
          });

          void this.notificationsService.sendPush(
            remainingConfirmed.map((mp) => mp.user_id),
            'Atenção! ⚠️',
            `A partida ${match.title ?? match.location_name} precisa de mais jogadores`,
            { matchId },
          );
        } catch (findError) {
          this.logger.warn(
            `Falha ao buscar jogadores para notificação de quórum (leave): ${(findError as Error).message}`,
          );
        }
      }
    } catch (error) {
      await qr.rollbackTransaction();
      throw error;
    } finally {
      await qr.release();
    }

    // Reload fora da transação: se falhar aqui, não há risco de chamar
    // rollbackTransaction em uma transação já commitada.
    const refreshed = await this.matchPlayerRepository.findOne({
      where: { id: savedMatchPlayerId },
      relations: ['user'],
    });

    return this.toDto(refreshed!);
  }

  // Toggle de pagamento de um jogador. Apenas o organizador pode alterar.
  // ORDEM IMPORTA: verificar match (e organizador) ANTES de buscar o player.
  async updatePayment(
    matchId: string,
    targetUserId: string,
    organizerId: string,
  ): Promise<MatchPlayerResponseDto> {
    const match = await this.matchRepository.findOne({
      where: { id: matchId },
    });

    if (!match) {
      throw new NotFoundException('Partida não encontrada');
    }

    if (match.organizer_id !== organizerId) {
      throw new ForbiddenException(
        'Apenas o organizador pode atualizar o pagamento',
      );
    }

    if (
      match.status === MatchStatus.CANCELLED ||
      match.status === MatchStatus.CLOSED
    ) {
      throw new BadRequestException(
        'Não é possível atualizar pagamento em partida com status ' +
          match.status,
      );
    }

    const matchPlayer = await this.matchPlayerRepository.findOne({
      where: {
        match: { id: matchId },
        user: { id: targetUserId },
        status: In([MatchPlayerStatus.CONFIRMED, MatchPlayerStatus.WAITLIST]),
      },
      relations: ['user'],
    });

    if (!matchPlayer) {
      throw new NotFoundException('Jogador não está inscrito nesta partida');
    }

    // Toggle: PENDING → PAID, PAID → PENDING
    matchPlayer.payment_status =
      matchPlayer.payment_status === PaymentStatus.PENDING
        ? PaymentStatus.PAID
        : PaymentStatus.PENDING;

    await this.matchPlayerRepository.save(matchPlayer);

    return this.toDto(matchPlayer);
  }

  // Remove um jogador da partida. Apenas o organizador pode remover.
  // Se o jogador era CONFIRMED: promove primeiro da waitlist (se houver)
  // e verifica se a partida cai abaixo do quórum mínimo.
  async removePlayer(
    matchId: string,
    targetUserId: string,
    organizerId: string,
  ): Promise<MatchPlayerResponseDto> {
    const qr = this.dataSource.createQueryRunner();
    await qr.connect();
    await qr.startTransaction();

    try {
      const match = await qr.manager.findOne(Match, {
        where: { id: matchId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!match) {
        throw new NotFoundException('Partida não encontrada');
      }

      // Verificação temporal: antes de qualquer outro check de status
      if (match.scheduled_at < new Date()) {
        throw new BadRequestException('Partida já aconteceu');
      }

      if (match.organizer_id !== organizerId) {
        throw new ForbiddenException(
          'Apenas o organizador pode remover jogadores',
        );
      }

      if (
        match.status !== MatchStatus.OPEN &&
        match.status !== MatchStatus.CONFIRMED
      ) {
        throw new BadRequestException(
          'Não é possível remover jogador de partida com status ' +
            match.status,
        );
      }

      const matchPlayer = await qr.manager.findOne(MatchPlayer, {
        where: {
          match: { id: matchId },
          user: { id: targetUserId },
          status: In([MatchPlayerStatus.CONFIRMED, MatchPlayerStatus.WAITLIST]),
        },
      });

      if (!matchPlayer) {
        throw new NotFoundException('Jogador não está inscrito nesta partida');
      }

      const wasConfirmed = matchPlayer.status === MatchPlayerStatus.CONFIRMED;
      matchPlayer.status = MatchPlayerStatus.REMOVED;
      matchPlayer.position = null;
      await qr.manager.save(MatchPlayer, matchPlayer);

      // Hoistados para uso no push pós-commit (fora do if(wasConfirmed))
      let promotedUserId: string | null = null;
      let confirmedAfter = 0;

      if (wasConfirmed) {
        promotedUserId = await this.promoteFirstFromWaitlist(
          matchId,
          qr.manager,
        );

        confirmedAfter = await qr.manager.count(MatchPlayer, {
          where: {
            match: { id: matchId },
            status: MatchPlayerStatus.CONFIRMED,
          },
        });

        if (
          confirmedAfter < match.min_players &&
          match.status === MatchStatus.CONFIRMED
        ) {
          await qr.manager.update(Match, matchId, {
            status: MatchStatus.OPEN,
          });
          this.logger.log(
            `Partida ${matchId} abaixo do quórum após remoção — status → OPEN`,
          );
        }
      }

      await qr.commitTransaction();

      // Push para o jogador removido
      void this.notificationsService.sendPush(
        [targetUserId],
        'Removido da partida',
        `Você foi removido da partida ${match.title ?? match.location_name}`,
        { matchId },
      );

      // Push se promoveu alguém da waitlist
      if (promotedUserId) {
        void this.notificationsService.sendPush(
          [promotedUserId],
          'Vaga confirmada! 🎉',
          `Você foi promovido na partida ${match.title ?? match.location_name}`,
          { matchId },
        );
      }

      // Push se quórum perdido (CONFIRMED → OPEN)
      // find() em try/catch próprio: se falhar após commit, não aciona rollback
      // na transação já finalizada nem oculta o erro real ao cliente.
      if (
        wasConfirmed &&
        confirmedAfter < match.min_players &&
        match.status === MatchStatus.CONFIRMED
      ) {
        try {
          const remainingConfirmed = await this.matchPlayerRepository.find({
            where: {
              match: { id: matchId },
              status: MatchPlayerStatus.CONFIRMED,
            },
            select: ['user_id'],
          });

          void this.notificationsService.sendPush(
            remainingConfirmed.map((mp) => mp.user_id),
            'Atenção! ⚠️',
            `A partida ${match.title ?? match.location_name} precisa de mais jogadores`,
            { matchId },
          );
        } catch (findError) {
          this.logger.warn(
            `Falha ao buscar jogadores para notificação de quórum (removePlayer): ${(findError as Error).message}`,
          );
        }
      }

      // Recarregar com relação do usuário para popular MatchPlayerResponseDto
      const withUser = await this.matchPlayerRepository.findOne({
        where: { id: matchPlayer.id },
        relations: ['user'],
      });

      return this.toDto(withUser!);
    } catch (error) {
      await qr.rollbackTransaction();
      throw error;
    } finally {
      await qr.release();
    }
  }

  // Promove manualmente um jogador da waitlist para CONFIRMED.
  // Apenas o organizador pode promover.
  // max_players NÃO é verificado — organizador tem autonomia para promover
  // além da capacidade original da partida se necessário.
  async promotePlayer(
    matchId: string,
    targetUserId: string,
    organizerId: string,
  ): Promise<MatchPlayerResponseDto> {
    const qr = this.dataSource.createQueryRunner();
    await qr.connect();
    await qr.startTransaction();

    try {
      const match = await qr.manager.findOne(Match, {
        where: { id: matchId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!match) {
        throw new NotFoundException('Partida não encontrada');
      }

      // Verificação temporal: antes de qualquer outro check de status
      if (match.scheduled_at < new Date()) {
        throw new BadRequestException('Partida já aconteceu');
      }

      if (match.organizer_id !== organizerId) {
        throw new ForbiddenException(
          'Apenas o organizador pode promover jogadores',
        );
      }

      if (
        match.status !== MatchStatus.OPEN &&
        match.status !== MatchStatus.CONFIRMED
      ) {
        throw new BadRequestException(
          'Não é possível promover jogador em partida com status ' +
            match.status,
        );
      }

      const matchPlayer = await qr.manager.findOne(MatchPlayer, {
        where: {
          match: { id: matchId },
          user: { id: targetUserId },
        },
      });

      if (!matchPlayer) {
        throw new NotFoundException('Jogador não encontrado nesta partida');
      }

      if (matchPlayer.status === MatchPlayerStatus.CONFIRMED) {
        throw new BadRequestException('Jogador já está confirmado');
      }

      if (
        matchPlayer.status === MatchPlayerStatus.CANCELLED ||
        matchPlayer.status === MatchPlayerStatus.REMOVED
      ) {
        throw new BadRequestException('Jogador não está na waitlist');
      }

      // Promover: WAITLIST → CONFIRMED, limpar posição na fila
      matchPlayer.status = MatchPlayerStatus.CONFIRMED;
      matchPlayer.position = null;
      await qr.manager.save(MatchPlayer, matchPlayer);
      this.logger.log(
        `Jogador ${matchPlayer.user_id} promovido manualmente para CONFIRMED na partida ${matchId}`,
      );

      // max_players NÃO verificado — organizador tem autonomia sobre o limite
      const confirmedAfter = await qr.manager.count(MatchPlayer, {
        where: {
          match: { id: matchId },
          status: MatchPlayerStatus.CONFIRMED,
        },
      });

      if (
        confirmedAfter >= match.min_players &&
        match.status === MatchStatus.OPEN
      ) {
        await qr.manager.update(Match, matchId, {
          status: MatchStatus.CONFIRMED,
        });
        this.logger.log(
          `Partida ${matchId} atingiu quórum após promoção manual — status → CONFIRMED`,
        );
      }

      await qr.commitTransaction();

      const withUser = await this.matchPlayerRepository.findOne({
        where: { id: matchPlayer.id },
        relations: ['user'],
      });

      return this.toDto(withUser!);
    } catch (error) {
      await qr.rollbackTransaction();
      throw error;
    } finally {
      await qr.release();
    }
  }

  // Lista jogadores de uma partida (CONFIRMED e WAITLIST).
  // CONFIRMED aparecem primeiro, depois WAITLIST ordenados por posição.
  // CANCELLED e REMOVED são excluídos da listagem.
  async listPlayers(matchId: string): Promise<MatchPlayerResponseDto[]> {
    const matchExists = await this.matchRepository.findOne({
      where: { id: matchId },
    });

    if (!matchExists) {
      throw new NotFoundException('Partida não encontrada');
    }

    const players = await this.matchPlayerRepository
      .createQueryBuilder('mp')
      .leftJoinAndSelect('mp.user', 'user')
      .where('mp.match_id = :matchId', { matchId })
      .andWhere('mp.status IN (:...statuses)', {
        statuses: [MatchPlayerStatus.CONFIRMED, MatchPlayerStatus.WAITLIST],
      })
      // CONFIRMED primeiro (0), depois WAITLIST (1) ordenados por posição na fila.
      // NULLS LAST: CONFIRMED têm position=null → ficam após os com posição definida
      // dentro do próprio grupo, mas o grupo CONFIRMED (0) já vem antes do WAITLIST (1).
      .orderBy(`CASE WHEN mp.status = 'CONFIRMED' THEN 0 ELSE 1 END`, 'ASC')
      .addOrderBy('mp.position', 'ASC', 'NULLS LAST')
      .addOrderBy('mp.created_at', 'ASC')
      .getMany();

    return players.map((p) => this.toDto(p));
  }
}
