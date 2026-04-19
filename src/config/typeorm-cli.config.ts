import { DataSource } from 'typeorm';
import { SnakeNamingStrategy } from 'typeorm-naming-strategies';
import * as dotenv from 'dotenv';

// Carregar .env manualmente — este arquivo é executado via CLI fora do
// contexto do NestJS (sem ConfigModule).
dotenv.config();

// DataSource para os comandos do TypeORM CLI:
// npm run typeorm:generate, typeorm:run, typeorm:revert
export default new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL,
  entities: ['src/database/entities/*.entity.ts'],
  migrations: ['src/database/migrations/*.ts'],
  namingStrategy: new SnakeNamingStrategy(),
  ssl:
    process.env.NODE_ENV === 'production'
      ? { rejectUnauthorized: false }
      : false,
});
