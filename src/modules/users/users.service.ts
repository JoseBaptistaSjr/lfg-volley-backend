import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { plainToInstance } from 'class-transformer';
import { User } from '../../database/entities/user.entity';
import { MatchPlayer } from '../../database/entities/match-player.entity';
import { Rating } from '../../database/entities/rating.entity';
import {
  MatchPlayerStatus,
  MatchStatus,
} from '../../common/types/enums/match.enums';
import { IAuthUser } from '../../common/types/auth-user.interface';
import { UserResponseDto } from './dto/user-response.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { PlayerStatsResponseDto } from './dto/player-stats-response.dto';

// Número de no-shows necessários para exibir o badge de cancelamento.
// Decisão técnica: constante no service (não configurável na V1).
const NO_SHOW_BADGE_THRESHOLD = 3;

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(MatchPlayer)
    private readonly matchPlayerRepository: Repository<MatchPlayer>,
    @InjectRepository(Rating)
    private readonly ratingRepository: Repository<Rating>,
  ) {}

  // Busca o usuário pelo id ou cria um novo registro se não existir.
  // Chamado em GET /users/me para garantir que o usuário existe no banco
  // após o primeiro login via Supabase Auth.
  // Tradeoff V1: implica uma escrita potencial em todo GET /users/me.
  // Otimização por cache pode ser adicionada em versões futuras.
  async findOrCreate(authUser: IAuthUser): Promise<UserResponseDto> {
    let user = await this.userRepository.findOne({
      where: { id: authUser.id },
    });

    if (!user) {
      this.logger.log(
        `Primeiro acesso do usuário ${authUser.email} — criando registro`,
      );

      user = this.userRepository.create({
        id: authUser.id,
        email: authUser.email,
        name: authUser.name,
        avatar_url: authUser.avatar_url,
      });

      try {
        await this.userRepository.save(user);
      } catch (error) {
        // Código 23505 = violação de UNIQUE/PK — race condition: dois requests
        // simultâneos no primeiro login. Buscar o registro criado pelo outro request.
        if (
          error instanceof QueryFailedError &&
          (error.driverError as { code?: string }).code === '23505'
        ) {
          const existing = await this.userRepository.findOne({
            where: { id: authUser.id },
          });
          if (existing) user = existing;
        } else {
          throw error;
        }
      }
    }

    return plainToInstance(UserResponseDto, user, {
      excludeExtraneousValues: true,
    });
  }

  // Atualiza os campos do perfil do usuário autenticado.
  // Lança NotFoundException se o usuário não existir no banco.
  // Object.assign ignora campos undefined — campos não enviados no PATCH
  // não sobrescrevem os valores existentes.
  async updateMe(userId: string, dto: UpdateUserDto): Promise<UserResponseDto> {
    const user = await this.userRepository.findOne({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundException('Usuário não encontrado');
    }

    Object.assign(user, dto);
    await this.userRepository.save(user);

    return plainToInstance(UserResponseDto, user, {
      excludeExtraneousValues: true,
    });
  }

  // Retorna estatísticas agregadas de um jogador: partidas e avaliações recebidas.
  // Usa queries raw para agregações com GROUP BY.
  async getPlayerStats(userId: string): Promise<PlayerStatsResponseDto> {
    const user = await this.userRepository.findOne({ where: { id: userId } });

    if (!user) {
      throw new NotFoundException('Usuário não encontrado');
    }

    // Total de partidas jogadas: CONFIRMED em partidas já encerradas (CLOSED).
    // Partidas futuras ou canceladas não contam.
    const totalMatches: number = await this.matchPlayerRepository.count({
      where: {
        user: { id: userId },
        status: MatchPlayerStatus.CONFIRMED,
        match: { status: MatchStatus.CLOSED },
      },
    });

    // Query combinada: total + skill_votes + conduct_votes em um único round trip.
    // total_ratings_received = below + balanced + above (não requer COUNT separado).
    // COALESCE garante 0 quando não há avaliações (SUM de conjunto vazio = NULL).
    const rows: Array<{
      total: string;
      below: string;
      balanced: string;
      above: string;
      up: string;
      down: string;
    }> = await this.ratingRepository.manager.query(
      `SELECT
         COUNT(*) AS total,
         COALESCE(SUM(CASE WHEN skill_vote = 'BELOW' THEN 1 ELSE 0 END), 0) AS below,
         COALESCE(SUM(CASE WHEN skill_vote = 'BALANCED' THEN 1 ELSE 0 END), 0) AS balanced,
         COALESCE(SUM(CASE WHEN skill_vote = 'ABOVE' THEN 1 ELSE 0 END), 0) AS above,
         COALESCE(SUM(CASE WHEN conduct_vote = 'UP' THEN 1 ELSE 0 END), 0) AS up,
         COALESCE(SUM(CASE WHEN conduct_vote = 'DOWN' THEN 1 ELSE 0 END), 0) AS down
       FROM ratings
       WHERE rated_id = $1`,
      [userId],
    );

    const agg = rows[0];

    return plainToInstance(
      PlayerStatsResponseDto,
      {
        total_matches: totalMatches,
        total_ratings_received: parseInt(agg.total, 10),
        skill_votes: {
          below: parseInt(agg.below, 10),
          balanced: parseInt(agg.balanced, 10),
          above: parseInt(agg.above, 10),
        },
        conduct_votes: {
          up: parseInt(agg.up, 10),
          down: parseInt(agg.down, 10),
        },
        has_cancellation_badge: user.no_show_count >= NO_SHOW_BADGE_THRESHOLD,
      },
      { excludeExtraneousValues: true },
    );
  }
}
