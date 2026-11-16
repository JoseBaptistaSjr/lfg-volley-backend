import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';
import { IsOptionalNotNull } from '../../../common/decorators/is-optional-not-null.decorator';
import {
  PlayerLevel,
  PlayerPosition,
} from '../../../common/types/enums/user.enums';

// DTO para PATCH /users/me.
// Todos os campos são opcionais — o usuário pode atualizar apenas o que desejar.
// no_show_count NÃO está aqui — não pode ser alterado pelo próprio usuário.
export class UpdateUserDto {
  @IsString()
  @MinLength(1)
  @IsOptionalNotNull()
  name?: string;

  @IsString()
  @IsOptional()
  city?: string;

  @IsEnum(PlayerLevel)
  @IsOptional()
  self_level?: PlayerLevel;

  @IsArray()
  @ArrayMaxSize(5)
  @IsEnum(PlayerPosition, { each: true })
  @IsOptional()
  positions?: PlayerPosition[];
}
