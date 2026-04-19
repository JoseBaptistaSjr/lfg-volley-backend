// Tipo do usuário injetado no request pelo SupabaseAuthGuard.
// Representa os dados extraídos do JWT — não é a entity User do banco.
export interface IAuthUser {
  id: string;
  email: string;
  name: string;
  avatar_url: string | null;
}
