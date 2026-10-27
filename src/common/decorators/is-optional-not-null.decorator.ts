import { ValidateIf } from 'class-validator';

// Variante de @IsOptional() que pula a validação apenas quando o campo está
// ausente (undefined). @IsOptional() também pula null — em PATCH isso deixava
// passar null para colunas NOT NULL e resultava em erro 500 do banco.
// Usar em campos opcionais de DTOs de update cuja coluna não aceita null.
export function IsOptionalNotNull(): PropertyDecorator {
  return ValidateIf((_object, value) => value !== undefined);
}
