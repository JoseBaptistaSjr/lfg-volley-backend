import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { plainToInstance } from 'class-transformer';
import { User } from '../../database/entities/user.entity';
import { MatchPlayer } from '../../database/entities/match-player.entity';
import { Rating } from '../../database/entities/rating.entity';
import { MatchPlayerStatus } from '../../common/types/enums/match.enums';
import { IAuthUser } from '../../common/types/auth-user.interface';
import { UserResponseDto } from './dto/user-response.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { PlayerStatsResponseDto } from './dto/player-stats-response.dto';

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

      await this.userRepository.save(user);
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

    // Total de partidas como CONFIRMED
    const totalMatches: number = await this.matchPlayerRepository.count({
      where: { user: { id: userId }, status: MatchPlayerStatus.CONFIRMED },
    });

    // Total de avaliações recebidas
    const totalRatingsReceived: number = await this.ratingRepository.count({
      where: { rated: { id: userId } },
    });

    // Skill votes agrupados por valor
    const skillRows: Array<{ skill_vote: string; count: string }> =
      await this.ratingRepository.manager.query(
        `SELECT skill_vote, COUNT(*)::int AS count
         FROM ratings
         WHERE rated_id = $1
         GROUP BY skill_vote`,
        [userId],
      );

    const skillMap = new Map(
      skillRows.map((r) => [r.skill_vote, parseInt(r.count, 10)]),
    );

    // Conduct votes agrupados por valor
    const conductRows: Array<{ conduct_vote: string; count: string }> =
      await this.ratingRepository.manager.query(
        `SELECT conduct_vote, COUNT(*)::int AS count
         FROM ratings
         WHERE rated_id = $1
         GROUP BY conduct_vote`,
        [userId],
      );

    const conductMap = new Map(
      conductRows.map((r) => [r.conduct_vote, parseInt(r.count, 10)]),
    );

    return plainToInstance(
      PlayerStatsResponseDto,
      {
        total_matches: totalMatches,
        total_ratings_received: totalRatingsReceived,
        skill_votes: {
          below: skillMap.get('BELOW') ?? 0,
          balanced: skillMap.get('BALANCED') ?? 0,
          above: skillMap.get('ABOVE') ?? 0,
        },
        conduct_votes: {
          up: conductMap.get('UP') ?? 0,
          down: conductMap.get('DOWN') ?? 0,
        },
      },
      { excludeExtraneousValues: true },
    );
  }
}
