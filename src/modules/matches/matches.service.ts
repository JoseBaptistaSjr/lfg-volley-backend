import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, QueryFailedError, Repository } from 'typeorm';
import { plainToInstance } from 'class-transformer';
import { Match } from '../../database/entities/match.entity';
import { User } from '../../database/entities/user.entity';
import { MatchPlayer } from '../../database/entities/match-player.entity';
import {
  MatchPlayerStatus,
  MatchStatus,
  Modality,
} from '../../common/types/enums/match.enums';
import { CreateMatchDto } from './dto/create-match.dto';
import { UpdateMatchDto } from './dto/update-match.dto';
import { ListMatchesQueryDto } from './dto/list-matches-query.dto';
import { MatchResponseDto } from './dto/match-response.dto';
import { NotificationsService } from '../notifications/notifications.service';
import { AlertsService } from '../alerts/alerts.service';

// Número mínimo de jogadores por modalidade (total, ambos os times)
const MODALITY_MIN_PLAYERS: Record<Modality, number> = {
  [Modality.V2]: 4,
  [Modality.V3]: 6,
  [Modality.V4]: 8,
  [Modality.V6]: 12,
};

@Injectable()
export class MatchesService {
  private readonly logger = new Logger(MatchesService.name);

  constructor(
    @InjectRepository(Match)
    private readonly matchRepository: Repository<Match>,
    @InjectRepository(MatchPlayer)
    private readonly matchPlayerRepository: Repository<MatchPlayer>,
    private readonly notificationsService: NotificationsService,
    private readonly alertsService: AlertsService,
  ) {}

  // Valida regras cross-field que não podem ser expressas no DTO:
  // - min_players >= base mínima da modalidade
  // - max_players >= min_players
  private validatePlayerCounts(
    modality: Modality,
    minPlayers: number,
    maxPlayers: number,
  ): void {
    const base = MODALITY_MIN_PLAYERS[modality];

    if (minPlayers < base) {
      throw new BadRequestException(
        `min_players para modalidade ${modality} deve ser >= ${base}`,
      );
    }

    if (maxPlayers < minPlayers) {
      throw new BadRequestException('max_players deve ser >= min_players');
    }
  }

  // Valida que scheduled_at é uma data futura.
  // Chamado ao criar uma partida e ao atualizar explicitamente o campo.
  private validateScheduledAtInFuture(scheduledAt: string): void {
    if (new Date(scheduledAt) <= new Date()) {
      throw new BadRequestException('scheduled_at deve ser uma data futura');
    }
  }

  // Valida que confirmation_deadline é anterior a scheduled_at.
  // Chamado quando qualquer um dos dois campos é atualizado —
  // usa o valor efetivo (novo ou existente no banco) de cada campo.
  private validateDeadlineBeforeScheduled(
    deadline: string,
    scheduledAt: string,
  ): void {
    if (new Date(deadline) >= new Date(scheduledAt)) {
      throw new BadRequestException(
        'confirmation_deadline deve ser anterior a scheduled_at',
      );
    }
  }

  private toDto(match: Match): MatchResponseDto {
    return plainToInstance(MatchResponseDto, match, {
      excludeExtraneousValues: true,
    });
  }

  // Popula confirmed_count em batch para um array de matches.
  // Evita N queries individuais — uma query agrupada por match.
  // Reutilizado por findNearby, findOrganized e findParticipating.
  private async populateConfirmedCounts(
    matches: Match[],
  ): Promise<MatchResponseDto[]> {
    if (matches.length === 0) return [];

    const matchIds = matches.map((m) => m.id);

    const counts: Array<{ match_id: string; count: string }> =
      await this.matchPlayerRepository.manager.query(
        `SELECT match_id, COUNT(*)::int AS count
         FROM match_players
         WHERE match_id = ANY($1) AND status = $2
         GROUP BY match_id`,
        [matchIds, MatchPlayerStatus.CONFIRMED],
      );

    const countMap = new Map(
      counts.map((r) => [r.match_id, parseInt(r.count, 10)]),
    );

    return matches.map((m) => {
      const dto = this.toDto(m);
      dto.confirmed_count = countMap.get(m.id) ?? 0;
      return dto;
    });
  }

  // Cria uma nova partida com status OPEN.
  // O organizador é o usuário autenticado.
  async create(userId: string, dto: CreateMatchDto): Promise<MatchResponseDto> {
    this.validatePlayerCounts(dto.modality, dto.min_players, dto.max_players);
    this.validateScheduledAtInFuture(dto.scheduled_at);
    this.validateDeadlineBeforeScheduled(
      dto.confirmation_deadline,
      dto.scheduled_at,
    );

    const match = this.matchRepository.create({
      ...dto,
      scheduled_at: new Date(dto.scheduled_at),
      confirmation_deadline: new Date(dto.confirmation_deadline),
      organizer: { id: userId } as User,
      status: MatchStatus.OPEN,
    });

    try {
      const saved = await this.matchRepository.save(match);
      this.logger.log(`Partida criada: ${saved.id} por usuário ${userId}`);

      // Disparar alertas para usuários na área — fire-and-forget
      void this.alertsService.triggerForMatch(
        saved.id,
        dto.latitude,
        dto.longitude,
        dto.title ?? null,
        userId,
      );

      return this.findOne(saved.id, userId);
    } catch (error) {
      // Código 23503 = violação de FK no PostgreSQL.
      // Ocorre quando o organizador não tem registro em 'users' — chame GET /users/me antes.
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string }).code === '23503'
      ) {
        throw new BadRequestException(
          'Perfil de usuário não encontrado. Chame GET /users/me antes de criar uma partida.',
        );
      }
      throw error;
    }
  }

  // Busca partidas próximas usando ST_DWithin do PostGIS.
  // ATENÇÃO: ST_MakePoint recebe (longitude, latitude) — longitude PRIMEIRO.
  // ST_DWithin com geography recebe distância em METROS.
  // A expressão do ST_DWithin precisa ser idêntica à do índice GiST
  // idx_matches_location: qualquer diferença faz o banco voltar ao seq scan.
  // Protegido pelo teste test/nearby-index.e2e-spec.ts.
  buildNearbyQuery(query: ListMatchesQueryDto) {
    const {
      latitude,
      longitude,
      radius_km = 10,
      level,
      status,
      page = 1,
      limit = 20,
    } = query;

    const radiusMeters = radius_km * 1000;
    const offset = (page - 1) * limit;

    const qb = this.matchRepository
      .createQueryBuilder('match')
      .leftJoinAndSelect('match.organizer', 'organizer')
      .where(
        // longitude PRIMEIRO em ST_MakePoint — ordem contrária causa bug silencioso
        `ST_DWithin(
          ST_MakePoint(match.longitude, match.latitude)::geography,
          ST_MakePoint(:lng, :lat)::geography,
          :radiusMeters
        )`,
        { lat: latitude, lng: longitude, radiusMeters },
      )
      // Apenas partidas futuras — partidas que já aconteceram não são joináveis
      .andWhere('match.scheduled_at > NOW()')
      .orderBy('match.scheduled_at', 'ASC')
      .skip(offset)
      .take(limit);

    if (status) {
      // Filtro exato quando o cliente informa um status específico.
      qb.andWhere('match.status = :status', { status });
    } else {
      // Listagem pública padrão: partidas ativas (OPEN e CONFIRMED).
      // CONFIRMED/lotadas permanecem visíveis; CANCELLED e CLOSED ficam de fora.
      qb.andWhere('match.status IN (:...statuses)', {
        statuses: [MatchStatus.OPEN, MatchStatus.CONFIRMED],
      });
    }

    if (level) {
      // Incluir partidas abertas a todos (level_filter = null) além do nível exato.
      // level_filter = null significa que qualquer nível pode participar.
      qb.andWhere(
        '(match.level_filter = :level OR match.level_filter IS NULL)',
        { level },
      );
    }

    return qb;
  }

  async findNearby(query: ListMatchesQueryDto): Promise<{
    data: MatchResponseDto[];
    meta: { page: number; limit: number; total: number };
  }> {
    const { page = 1, limit = 20 } = query;
    const qb = this.buildNearbyQuery(query);

    const [matches, total] = await qb.getManyAndCount();

    return {
      data: await this.populateConfirmedCounts(matches),
      meta: { page, limit, total },
    };
  }

  // Retorna todas as partidas organizadas pelo userId, ordenadas por data DESC.
  // Inclui todos os status (CANCELLED incluído — histórico completo).
  async findOrganized(
    userId: string,
    page: number,
    limit: number,
  ): Promise<{
    data: MatchResponseDto[];
    meta: { page: number; limit: number; total: number };
  }> {
    const [matches, total] = await this.matchRepository.findAndCount({
      where: { organizer: { id: userId } },
      relations: ['organizer'],
      order: { scheduled_at: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });

    return {
      data: await this.populateConfirmedCounts(matches),
      meta: { page, limit, total },
    };
  }

  // Retorna partidas em que o userId é jogador ativo (CONFIRMED ou WAITLIST).
  // Exclui partidas onde o usuário cancelou ou foi removido.
  // leftJoinAndSelect no organizer é obrigatório — sem ele, OrganizerDto fica null.
  async findParticipating(
    userId: string,
    page: number,
    limit: number,
  ): Promise<{
    data: MatchResponseDto[];
    meta: { page: number; limit: number; total: number };
  }> {
    const [matches, total] = await this.matchRepository
      .createQueryBuilder('match')
      .innerJoin(
        'match_players',
        'mp',
        'mp.match_id = match.id AND mp.user_id = :userId AND mp.status IN (:...statuses)',
        {
          userId,
          statuses: [MatchPlayerStatus.CONFIRMED, MatchPlayerStatus.WAITLIST],
        },
      )
      .leftJoinAndSelect('match.organizer', 'organizer')
      .orderBy('match.scheduled_at', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      data: await this.populateConfirmedCounts(matches),
      meta: { page, limit, total },
    };
  }

  // Retorna detalhes de uma partida com dados do organizador.
  // requesterId opcional: se fornecido, aplica filtro condicional em
  // pix_key e whatsapp_group_url baseado no status do solicitante.
  // Lança NotFoundException se não encontrada.
  async findOne(
    matchId: string,
    requesterId?: string,
  ): Promise<MatchResponseDto> {
    const match = await this.matchRepository.findOne({
      where: { id: matchId },
      relations: ['organizer'],
    });

    if (!match) {
      throw new NotFoundException('Partida não encontrada');
    }

    const dto = this.toDto(match);

    dto.confirmed_count = await this.matchPlayerRepository.count({
      where: {
        match: { id: matchId },
        status: MatchPlayerStatus.CONFIRMED,
      },
    });

    // Filtro condicional de campos sensíveis baseado em status do requesterId.
    // Por padrão (sem requesterId), campos ficam null após plainToInstance.
    if (requesterId) {
      if (match.organizer_id === requesterId) {
        // Shortcut: organizador sempre vê — sem query adicional
        dto.pix_key = match.pix_key;
        dto.whatsapp_group_url = match.whatsapp_group_url;
      } else {
        // Verificar se requesterId é jogador CONFIRMED nesta partida
        const isConfirmed = await this.matchPlayerRepository.count({
          where: {
            match: { id: matchId },
            user: { id: requesterId },
            status: MatchPlayerStatus.CONFIRMED,
          },
        });

        if (isConfirmed > 0) {
          dto.pix_key = match.pix_key;
          dto.whatsapp_group_url = match.whatsapp_group_url;
        }
        // Se não confirmado: campos permanecem null (comportamento padrão do DTO)
      }
    }

    return dto;
  }

  // Atualiza campos da partida. Apenas o organizador pode atualizar.
  // Só permite atualização quando status é OPEN.
  async update(
    matchId: string,
    userId: string,
    dto: UpdateMatchDto,
  ): Promise<MatchResponseDto> {
    const match = await this.matchRepository.findOne({
      where: { id: matchId },
      relations: ['organizer'],
    });

    if (!match) {
      throw new NotFoundException('Partida não encontrada');
    }

    if (match.organizer.id !== userId) {
      throw new ForbiddenException(
        'Apenas o organizador pode atualizar a partida',
      );
    }

    if (match.status !== MatchStatus.OPEN) {
      throw new BadRequestException(
        'Apenas partidas com status OPEN podem ser atualizadas',
      );
    }

    // "Data futura" só é validada quando o campo é explicitamente atualizado.
    // Cross-field (deadline < scheduled) é sempre validado quando qualquer
    // dos dois muda, cruzando com o valor efetivo (novo ou existente no banco).
    if (dto.scheduled_at) {
      this.validateScheduledAtInFuture(dto.scheduled_at);
    }
    if (dto.scheduled_at || dto.confirmation_deadline) {
      this.validateDeadlineBeforeScheduled(
        dto.confirmation_deadline ?? match.confirmation_deadline.toISOString(),
        dto.scheduled_at ?? match.scheduled_at.toISOString(),
      );
    }

    Object.assign(match, {
      ...dto,
      ...(dto.scheduled_at && { scheduled_at: new Date(dto.scheduled_at) }),
      ...(dto.confirmation_deadline && {
        confirmation_deadline: new Date(dto.confirmation_deadline),
      }),
    });

    await this.matchRepository.save(match);

    return this.findOne(matchId, userId);
  }

  // Cancela uma partida mudando status para CANCELLED.
  // NÃO deleta o registro — DELETE semântico de negócio, não de banco.
  // Apenas o organizador pode cancelar.
  async cancel(matchId: string, userId: string): Promise<MatchResponseDto> {
    const match = await this.matchRepository.findOne({
      where: { id: matchId },
      relations: ['organizer'],
    });

    if (!match) {
      throw new NotFoundException('Partida não encontrada');
    }

    if (match.organizer.id !== userId) {
      throw new ForbiddenException(
        'Apenas o organizador pode cancelar a partida',
      );
    }

    if (
      match.status === MatchStatus.CANCELLED ||
      match.status === MatchStatus.CLOSED
    ) {
      throw new BadRequestException('Partida já está cancelada ou encerrada');
    }

    // Coletar jogadores ANTES da transação — após, já serão CANCELLED.
    // select omitido: @RelationId não é suportado como coluna em FindOptions.select
    // do TypeORM 0.3.x; user_id é populado automaticamente sem select explícito.
    const playersToNotify = await this.matchPlayerRepository.find({
      where: {
        match: { id: matchId },
        status: In([MatchPlayerStatus.CONFIRMED, MatchPlayerStatus.WAITLIST]),
      },
    });
    const savedUserIds = playersToNotify.map((mp) => mp.user_id);

    match.status = MatchStatus.CANCELLED;

    // Transação atômica: cancelar match E match_players juntos.
    // Se um falha, o outro faz rollback automaticamente.
    // REMOVED e CANCELLED existentes não são afetados pelo WHERE.
    // NÃO incrementar no_show_count — cancelamento é do organizador (DT-006).
    await this.matchRepository.manager.transaction(async (manager) => {
      await manager.save(Match, match);

      // QueryBuilder obrigatório para batch update com IN — manager.update
      // com critério In não funciona corretamente para múltiplos valores.
      await manager
        .createQueryBuilder()
        .update(MatchPlayer)
        .set({ status: MatchPlayerStatus.CANCELLED, position: null })
        .where('match_id = :matchId AND status IN (:...statuses)', {
          matchId,
          statuses: [MatchPlayerStatus.CONFIRMED, MatchPlayerStatus.WAITLIST],
        })
        .execute();
    });

    // Push pós-transação: notificar jogadores que foram cancelados
    void this.notificationsService.sendPush(
      savedUserIds,
      'Partida cancelada',
      `A partida ${match.title ?? match.location_name} foi cancelada pelo organizador`,
      { matchId },
    );

    // findOne fora da transação — confirmed_count será 0 após cancelamento
    return this.findOne(matchId, userId);
  }
}
