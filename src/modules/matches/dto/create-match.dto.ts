import {
  IsDateString,
  IsEnum,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  Min,
  MinLength,
} from 'class-validator';
import { Type } from 'class-transformer';
import { Modality } from '../../../common/types/enums/match.enums';
import { PlayerLevel } from '../../../common/types/enums/user.enums';

// Validação cross-field (min_players vs modalidade, max_players vs min_players)
// é feita no MatchesService com BadRequestException.
// Motivo: class-validator exige registerDecorator para validação entre campos —
// complexidade desnecessária na V1.
export class CreateMatchDto {
  @IsString()
  @MinLength(1)
  @IsOptional()
  title?: string;

  @IsEnum(Modality)
  modality: Modality;

  @IsString()
  @MinLength(1)
  location_name: string;

  @IsString()
  @MinLength(1)
  location_address: string;

  @IsUrl()
  @IsOptional()
  location_url?: string;

  @IsLatitude()
  @Type(() => Number)
  latitude: number;

  @IsLongitude()
  @Type(() => Number)
  longitude: number;

  @IsDateString()
  scheduled_at: string;

  @IsInt()
  @Min(1)
  @Type(() => Number)
  min_players: number;

  @IsInt()
  @Min(1)
  @Type(() => Number)
  max_players: number;

  @IsEnum(PlayerLevel)
  @IsOptional()
  level_filter?: PlayerLevel;

  @Min(0)
  @Type(() => Number)
  @IsOptional()
  cost_per_player?: number;

  @IsString()
  @IsOptional()
  pix_key?: string;

  // Formato obrigatório: https://chat.whatsapp.com/<código>
  @Matches(/^https:\/\/chat\.whatsapp\.com\//, {
    message: 'whatsapp_group_url deve começar com https://chat.whatsapp.com/',
  })
  @IsOptional()
  whatsapp_group_url?: string;

  @IsDateString()
  confirmation_deadline: string;

  @IsInt()
  @Min(0)
  @Max(168)
  @Type(() => Number)
  @IsOptional()
  cancel_deadline_hours?: number;
}
