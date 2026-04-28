import { Expose } from 'class-transformer';

// DTO de resposta para endpoints de usuário.
// Nunca retornar a entity User diretamente nos endpoints.
// updated_at excluído intencionalmente — não relevante para o cliente mobile.
export class UserResponseDto {
  @Expose()
  id: string;

  @Expose()
  email: string;

  @Expose()
  name: string;

  @Expose()
  avatar_url: string | null;

  @Expose()
  city: string | null;

  @Expose()
  self_level: string | null;

  @Expose()
  positions: string[] | null;

  @Expose()
  no_show_count: number;

  @Expose()
  created_at: Date;
}
