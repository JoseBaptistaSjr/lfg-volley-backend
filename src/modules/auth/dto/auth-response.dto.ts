import { Expose } from 'class-transformer';

// DTO de resposta para GET /auth/me.
// Nunca retornar a entity User diretamente nos endpoints.
export class AuthResponseDto {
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
  no_show_count: number;

  @Expose()
  created_at: Date;
}
