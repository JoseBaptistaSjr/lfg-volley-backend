import { registerAs } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';

// Client Supabase usado pelo SupabaseAuthGuard (supabase.auth.getUser())
// e disponível para operações futuras (storage, realtime, etc.).
export default registerAs('supabase', () => {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;

  if (!url || !key) {
    throw new Error(
      'Variáveis SUPABASE_URL e SUPABASE_ANON_KEY são obrigatórias',
    );
  }

  return createClient(url, key);
});
