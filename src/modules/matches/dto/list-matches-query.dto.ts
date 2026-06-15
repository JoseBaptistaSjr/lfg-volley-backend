import {
  IsEnum,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsOptional,
  Max,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import { MatchStatus } from '../../../common/types/enums/match.enums';
import { PlayerLevel } from '../../../common/types/enums/user.enums';

// Query params para GET /matches.
// latitude e longitude são obrigatórios — busca por raio requer ponto central.
// @Type(() => Number) obrigatório: query params chegam como string do HTTP.
export class ListMatchesQueryDto {
  @IsLatitude()
  @Type(() => Number)
  latitude: number;

  @IsLongitude()
  @Type(() => Number)
  longitude: number;

  @IsInt()
  @Min(1)
  @Max(100)
  @Type(() => Number)
  @IsOptional()
  radius_km?: number = 10;

  @IsEnum(PlayerLevel)
  @IsOptional()
  level?: PlayerLevel;

  // Sem default: ausência significa "listagem pública padrão" (OPEN + CONFIRMED).
  // Partidas CONFIRMED/lotadas devem continuar visíveis — alguém pode cancelar
  // de última hora ou entrar na waitlist. Filtro exato só quando informado.
  @IsEnum(MatchStatus)
  @IsOptional()
  status?: MatchStatus;

  @IsInt()
  @Min(1)
  @Type(() => Number)
  @IsOptional()
  page?: number = 1;

  @IsInt()
  @Min(1)
  @Max(50)
  @Type(() => Number)
  @IsOptional()
  limit?: number = 20;
}
