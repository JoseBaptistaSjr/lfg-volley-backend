import { registerAs } from '@nestjs/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

// Client Supabase para operações futuras (storage, realtime, etc.).
// A validação de JWT nesta etapa é feita localmente via jsonwebtoken,
// não via este client.
export default registerAs('supabase', (): SupabaseClient => {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;

  if (!url || !key) {
    throw new Error(
      'Variáveis SUPABASE_URL e SUPABASE_ANON_KEY são obrigatórias',
    );
  }

  return createClient(url, key);
});
