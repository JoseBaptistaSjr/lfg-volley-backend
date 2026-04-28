import { registerAs } from '@nestjs/config';
import { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { SnakeNamingStrategy } from 'typeorm-naming-strategies';

// Configuração do TypeORM. synchronize SEMPRE false — migrations são executadas
// manualmente pelo dev via CLI.
// retryAttempts e retryDelay evitam que o bootstrap trave indefinidamente
// quando o banco não está disponível (ex: ambiente local sem .env configurado).
export default registerAs(
  'database',
  (): TypeOrmModuleOptions => ({
    type: 'postgres',
    url: process.env.DATABASE_URL,
    entities: [__dirname + '/../**/*.entity{.ts,.js}'],
    migrations: [__dirname + '/../database/migrations/*{.ts,.js}'],
    synchronize: false,
    logging: process.env.NODE_ENV === 'development',
    namingStrategy: new SnakeNamingStrategy(),
    ssl:
      process.env.NODE_ENV === 'production'
        ? { rejectUnauthorized: false }
        : false,
    retryAttempts: 3,
    retryDelay: 3000,
    // Força IPv4 — evita ENETUNREACH em redes sem rota IPv6 para o Supabase
    extra: { family: 4 },
  }),
);
