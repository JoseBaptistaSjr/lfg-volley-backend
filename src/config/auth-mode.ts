// Modo demo: autenticação sem Supabase, para rodar o projeto localmente sem
// nenhuma conta externa. Aceita apenas os usuários fictícios do seed.
// Em produção o modo é recusado: a aplicação não sobe (ver DT-015).
export function isDemoAuth(): boolean {
  if (process.env.AUTH_MODE !== 'demo') return false;

  if (process.env.NODE_ENV === 'production') {
    throw new Error('AUTH_MODE=demo não é permitido com NODE_ENV=production');
  }

  return true;
}
