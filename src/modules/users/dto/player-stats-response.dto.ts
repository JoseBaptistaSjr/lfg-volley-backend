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
}
