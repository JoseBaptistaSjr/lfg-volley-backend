import { DataSource } from 'typeorm';
import { SnakeNamingStrategy } from 'typeorm-naming-strategies';
import * as dotenv from 'dotenv';

// Carregar .env manualmente — este arquivo é executado via CLI fora do
// contexto do NestJS (sem ConfigModule).
dotenv.config();

// DataSource para os comandos do TypeORM CLI:
// npm run typeorm:generate, typeorm:run, typeorm:revert (TS, via ts-node)
// npm run migration:run:prod (JS compilado em dist/, sem ts-node — imagem Docker)
// Globs relativos a __dirname para funcionar tanto em src/ quanto em dist/.
export default new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL,
  entities: [__dirname + '/../database/entities/*.entity{.ts,.js}'],
  migrations: [__dirname + '/../database/migrations/*{.ts,.js}'],
  namingStrategy: new SnakeNamingStrategy(),
  ssl:
    process.env.NODE_ENV === 'production'
      ? { rejectUnauthorized: false }
      : false,
});
