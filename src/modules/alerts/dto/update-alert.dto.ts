import {
  IsBoolean,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsOptional,
  Max,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

// Todos os campos opcionais — atualiza apenas o que for enviado.
// active: false desativa o alerta sem endpoint separado de deactivate.
export class UpdateAlertDto {
  @IsLatitude()
  @Type(() => Number)
  @IsOptional()
  latitude?: number;

  @IsLongitude()
  @Type(() => Number)
  @IsOptional()
  longitude?: number;

  @IsInt()
  @Min(1)
  @Max(50)
  @Type(() => Number)
  @IsOptional()
  radius_km?: number;

  @IsBoolean()
  @IsOptional()
  active?: boolean;
}
