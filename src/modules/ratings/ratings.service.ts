import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { plainToInstance } from 'class-transformer';
import { Rating } from '../../database/entities/rating.entity';
import { Match } from '../../database/entities/match.entity';
import { MatchPlayer } from '../../database/entities/match-player.entity';
import {
  MatchPlayerStatus,
  MatchStatus,
} from '../../common/types/enums/match.enums';
import { CreateRatingDto } from './dto/create-rating.dto';
import { RatingResponseDto } from './dto/rating-response.dto';

@Injectable()
export class RatingsService {
  private readonly logger = new Logger(RatingsService.name);

  constructor(
    @InjectRepository(Rating)
    private readonly ratingRepository: Repository<Rating>,
    @InjectRepository(Match)
    private readonly matchRepository: Repository<Match>,
    @InjectRepository(MatchPlayer)
    private readonly matchPlayerRepository: Repository<MatchPlayer>,
  ) {}

  private toDto(rating: Rating): RatingResponseDto {
    return plainToInstance(RatingResponseDto, rating, {
      excludeExtraneousValues: true,
    });
  }

  // Cria uma avaliação. Validações na ordem: permissão ANTES de dados temporais.
  // Motivo: usuário sem permissão não deve receber informações sobre a partida
  // (datas, status) antes de ter sua participação verificada.
  async create(
    matchId: string,
    raterId: string,
    dto: CreateRatingDto,
  ): Promise<RatingResponseDto> {
    // 1. Match existe
    const match = await this.matchRepository.findOne({
      where: { id: matchId },
    });

    if (!match) {
      throw new NotFoundException('Partida não encontrada');
    }

    // 2. PERMISSÃO PRIMEIRO: rater participou como CONFIRMED
    const raterParticipation = await this.matchPlayerRepository.findOne({
      where: {
        match: { id: matchId },
        user: { id: raterId },
        status: MatchPlayerStatus.CONFIRMED,
      },
    });

    if (!raterParticipation) {
      throw new NotFoundException('Você não participou desta partida');
    }

    const now = new Date();

    // 3. Partida já aconteceu
    if (match.scheduled_at > now) {
      throw new BadRequestException('Partida ainda não aconteceu');
    }

    // 4. Status permite avaliação.
    // CLOSED é aceito antecipando a transição automática futura (Etapa 08/09)
    // quando a partida encerrar pelo prazo. Atualmente só CONFIRMED é alcançável.
    if (
      match.status !== MatchStatus.CONFIRMED &&
      match.status !== MatchStatus.CLOSED
    ) {
      throw new BadRequestException(
        'Avaliações só são permitidas em partidas CONFIRMED ou CLOSED',
      );
    }

    // 5. Janela de 24h após scheduled_at
    const deadline = new Date(
      match.scheduled_at.getTime() + 24 * 60 * 60 * 1000,
    );

    if (now > deadline) {
      throw new BadRequestException('Prazo de avaliação encerrado');
    }

    // 6. Auto-avaliação proibida
    if (raterId === dto.rated_id) {
      throw new BadRequestException('Não é possível avaliar a si mesmo');
    }

    // 7. Rated participou como CONFIRMED
    const ratedParticipation = await this.matchPlayerRepository.findOne({
      where: {
        match: { id: matchId },
        user: { id: dto.rated_id },
        status: MatchPlayerStatus.CONFIRMED,
      },
    });

    if (!ratedParticipation) {
      throw new NotFoundException(
        'Jogador avaliado não participou desta partida',
      );
    }

    // 8. Duplicata via findOne (NÃO via try/catch com erro PostgreSQL)
    const existing = await this.ratingRepository.findOne({
      where: {
        match: { id: matchId },
        rater: { id: raterId },
        rated: { id: dto.rated_id },
      },
    });

    if (existing) {
      throw new ConflictException('Você já avaliou este jogador nesta partida');
    }

    const rating = this.ratingRepository.create({
      match: { id: matchId },
      rater: { id: raterId },
      rated: { id: dto.rated_id },
      skill_vote: dto.skill_vote,
      conduct_vote: dto.conduct_vote,
    });

    let saved: Rating;
    try {
      saved = await this.ratingRepository.save(rating);
    } catch (error) {
      // Código 23505 = violação de UNIQUE(match_id, rater_id, rated_id).
      // Race condition: dois requests simultâneos passaram pelo findOne de duplicata.
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string }).code === '23505'
      ) {
        throw new ConflictException(
          'Você já avaliou este jogador nesta partida',
        );
      }
      throw error;
    }

    // Recarregar com relações para popular RatingResponseDto
    const withRelations = await this.ratingRepository.findOne({
      where: { id: saved.id },
      relations: ['rater', 'rated'],
    });

    this.logger.log(
      `Avaliação criada: rater=${raterId} → rated=${dto.rated_id} na partida ${matchId}`,
    );

    return this.toDto(withRelations!);
  }

  // Retorna APENAS as avaliações feitas pelo raterId nesta partida.
  // Avaliações cegas: jogador não vê o que recebeu, apenas o que deu.
  // Exige participação CONFIRMED — consistente com o check em create.
  async findByMatch(
    matchId: string,
    raterId: string,
  ): Promise<RatingResponseDto[]> {
    const matchExists = await this.matchRepository.findOne({
      where: { id: matchId },
    });

    if (!matchExists) {
      throw new NotFoundException('Partida não encontrada');
    }

    const participation = await this.matchPlayerRepository.findOne({
      where: {
        match: { id: matchId },
        user: { id: raterId },
        status: MatchPlayerStatus.CONFIRMED,
      },
    });

    if (!participation) {
      throw new NotFoundException('Você não participou desta partida');
    }

    const ratings = await this.ratingRepository.find({
      where: {
        match: { id: matchId },
        rater: { id: raterId },
      },
      relations: ['rater', 'rated'],
    });

    return ratings.map((r) => this.toDto(r));
  }
}
