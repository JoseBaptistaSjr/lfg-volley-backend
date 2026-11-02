// Importar ANTES do AppModule: os módulos são escolhidos ao carregar o arquivo.
process.env.AUTH_MODE = 'demo';
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_ANON_KEY;
