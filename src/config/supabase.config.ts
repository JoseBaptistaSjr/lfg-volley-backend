import { registerAs } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';
import { isDemoAuth } from './auth-mode';

// Client Supabase usado pelo SupabaseAuthGuard (supabase.auth.getUser())
// e disponível para operações futuras (storage, realtime, etc.).
// Em AUTH_MODE=demo o Supabase não é usado e as variáveis são dispensadas.
export default registerAs('supabase', () => {
  if (isDemoAuth()) return {};

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;

  if (!url || !key) {
    throw new Error(
      'Variáveis SUPABASE_URL e SUPABASE_ANON_KEY são obrigatórias',
    );
  }

  return createClient(url, key);
});
