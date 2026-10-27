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
import { IsOptionalNotNull } from '../../../common/decorators/is-optional-not-null.decorator';
import { PlayerLevel } from '../../../common/types/enums/user.enums';

// Campos que o organizador pode alterar após criação.
// NÃO incluir: modality, min_players, max_players —
// alterar esses campos após jogadores confirmados causaria inconsistência.
export class UpdateMatchDto {
  @IsString()
  @MinLength(1)
  @IsOptional()
  title?: string;

  @IsString()
  @MinLength(1)
  @IsOptionalNotNull()
  location_name?: string;

  @IsString()
  @MinLength(1)
  @IsOptionalNotNull()
  location_address?: string;

  @IsUrl()
  @IsOptional()
  location_url?: string;

  @IsLatitude()
  @Type(() => Number)
  @IsOptionalNotNull()
  latitude?: number;

  @IsLongitude()
  @Type(() => Number)
  @IsOptionalNotNull()
  longitude?: number;

  @IsDateString()
  @IsOptionalNotNull()
  scheduled_at?: string;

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

  @Matches(/^https:\/\/chat\.whatsapp\.com\//, {
    message: 'whatsapp_group_url deve começar com https://chat.whatsapp.com/',
  })
  @IsOptional()
  whatsapp_group_url?: string;

  @IsDateString()
  @IsOptionalNotNull()
  confirmation_deadline?: string;

  @IsInt()
  @Min(0)
  @Max(168)
  @Type(() => Number)
  @IsOptionalNotNull()
  cancel_deadline_hours?: number;
}
