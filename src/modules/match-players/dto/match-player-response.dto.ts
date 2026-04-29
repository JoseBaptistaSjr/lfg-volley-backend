import { Expose, Type } from 'class-transformer';

// Sub-DTO do jogador — apenas dados públicos, sem email
class PlayerDto {
  @Expose()
  id: string;

  @Expose()
  name: string;

  @Expose()
  avatar_url: string | null;
}

// DTO de resposta para endpoints de match_players.
// Nunca retornar a entity MatchPlayer diretamente.
export class MatchPlayerResponseDto {
  @Expose()
  id: string;

  @Expose()
  @Type(() => PlayerDto)
  user: PlayerDto;

  @Expose()
  status: string;

  @Expose()
  payment_status: string;

  // Posição na fila de espera. null para jogadores CONFIRMED.
  @Expose()
  position: number | null;

  @Expose()
  created_at: Date;
}
