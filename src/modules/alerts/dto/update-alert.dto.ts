import {
  IsBoolean,
  IsInt,
  IsLatitude,
  IsLongitude,
  Max,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import { IsOptionalNotNull } from '../../../common/decorators/is-optional-not-null.decorator';

// Todos os campos opcionais — atualiza apenas o que for enviado.
// active: false desativa o alerta sem endpoint separado de deactivate.
export class UpdateAlertDto {
  @IsLatitude()
  @Type(() => Number)
  @IsOptionalNotNull()
  latitude?: number;

  @IsLongitude()
  @Type(() => Number)
  @IsOptionalNotNull()
  longitude?: number;

  @IsInt()
  @Min(1)
  @Max(50)
  @Type(() => Number)
  @IsOptionalNotNull()
  radius_km?: number;

  @IsBoolean()
  @IsOptionalNotNull()
  active?: boolean;
}
