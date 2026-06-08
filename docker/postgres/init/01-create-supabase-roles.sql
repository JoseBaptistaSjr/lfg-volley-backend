-- Cria os roles do Supabase no banco local para que as migrations
-- que referenciam 'anon', 'authenticated' e 'service_role' funcionem
-- sem alteração no ambiente de desenvolvimento com Docker Compose.
-- Este script só executa uma vez, na criação do volume.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    CREATE ROLE anon NOLOGIN;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    CREATE ROLE service_role NOLOGIN;
  END IF;
END
$$;
