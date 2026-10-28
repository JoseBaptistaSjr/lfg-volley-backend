// Variáveis de ambiente dos testes E2E. Carregado em setupFiles (antes de
// qualquer import do AppModule) e no globalSetup.
export const E2E_DATABASE_URL =
  process.env.E2E_DATABASE_URL ??
  'postgresql://postgres:postgres@localhost:5440/lfg_volley_e2e';

// Trava de segurança: os E2E apagam o schema inteiro. Nunca rodar contra um
// banco que não seja explicitamente de teste.
export function assertE2EDatabase(url: string): void {
  const dbName = new URL(url).pathname.replace('/', '');
  if (!dbName.endsWith('_e2e')) {
    throw new Error(
      `E2E recusado: o banco "${dbName}" não termina com "_e2e". ` +
        'Os testes apagam todos os dados do banco alvo.',
    );
  }
}

export function applyE2EEnv(): void {
  assertE2EDatabase(E2E_DATABASE_URL);
  process.env.DATABASE_URL = E2E_DATABASE_URL;
  process.env.NODE_ENV = 'test';
  // O guard real é substituído nos E2E; o client só precisa ser construível
  process.env.SUPABASE_URL = 'http://localhost:54321';
  process.env.SUPABASE_ANON_KEY = 'e2e-anon-key';
  process.env.THROTTLE_LIMIT = '10000';
}
