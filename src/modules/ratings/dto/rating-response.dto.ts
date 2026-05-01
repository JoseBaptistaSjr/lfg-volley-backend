import { Expose, Type } from 'class-transformer';

// Redefinidos localmente para evitar dependência cruzada com match-players.
// Estruturalmente idênticos ao PlayerDto daquele módulo.
class RaterDto {
  @Expose() id: string;
  @Expose() name: string;
  @Expose() avatar_url: string | null;
}

class RatedDto {
  @Expose() id: string;
  @Expose() name: string;
  @Expose() avatar_url: string | null;
}

// DTO de resposta para avaliações.
// Nunca retornar a entity Rating diretamente.
export class RatingResponseDto {
  @Expose()
  id: string;

  @Expose()
  match_id: string;

  @Expose()
  @Type(() => RaterDto)
  rater: RaterDto;

  @Expose()
  @Type(() => RatedDto)
  rated: RatedDto;

  @Expose()
  skill_vote: string;

  @Expose()
  conduct_vote: string;

  @Expose()
  created_at: Date;
}
