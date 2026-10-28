import { execSync } from 'child_process';
import { Client } from 'pg';
import { applyE2EEnv, E2E_DATABASE_URL } from './e2e-env';

// Recria o schema do banco E2E e aplica TODAS as migrations do projeto via
// TypeORM CLI — o mesmo caminho usado em produção, validando as migrations.
export default async function globalSetup(): Promise<void> {
  applyE2EEnv();

  const client = new Client({ connectionString: E2E_DATABASE_URL });
  await client.connect();
  await client.query('DROP SCHEMA IF EXISTS public CASCADE');
  await client.query('DROP SCHEMA IF EXISTS extensions CASCADE');
  await client.query('CREATE SCHEMA public');
  await client.end();

  execSync(
    'npx typeorm-ts-node-commonjs migration:run -d src/config/typeorm-cli.config.ts',
    { stdio: 'pipe', env: process.env },
  );
}
