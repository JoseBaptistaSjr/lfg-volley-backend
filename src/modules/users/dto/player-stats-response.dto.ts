import { Expose, Type } from 'class-transformer';

class SkillVotesDto {
  @Expose() below: number;
  @Expose() balanced: number;
  @Expose() above: number;
}

class ConductVotesDto {
  @Expose() up: number;
  @Expose() down: number;
}

// DTO de resposta para estatísticas de um jogador.
// Dados agregados de partidas e avaliações recebidas.
export class PlayerStatsResponseDto {
  @Expose()
  total_matches: number;

  @Expose()
  total_ratings_received: number;

  @Expose()
  @Type(() => SkillVotesDto)
  skill_votes: SkillVotesDto;

  @Expose()
  @Type(() => ConductVotesDto)
  conduct_votes: ConductVotesDto;

  // Badge exibido quando jogador acumula cancelamentos tardios.
  // Threshold definido no UsersService (NO_SHOW_BADGE_THRESHOLD = 3).
  @Expose()
  has_cancellation_badge: boolean;
}
