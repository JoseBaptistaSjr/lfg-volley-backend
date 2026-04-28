import { setDefaultResultOrder } from 'node:dns';
// No Linux, hostnames com IPv4 e IPv6 preferem IPv6 por padrão (RFC 6724).
// Forçar IPv4 evita ENETUNREACH em redes sem rota para o endereço IPv6 do Supabase.
setDefaultResultOrder('ipv4first');

import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import helmet from 'helmet';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const logger = new Logger('Bootstrap');

  // Headers de segurança HTTP
  app.use(helmet());

  // CORS: aberto em desenvolvimento, restrito em produção
  app.enableCors({
    origin: process.env.NODE_ENV === 'production' ? [] : '*',
  });

  // Prefixo global da API — todos os endpoints terão /api/v1/ como base
  app.setGlobalPrefix(process.env.API_PREFIX ?? 'api/v1');

  // Validação global de DTOs:
  // whitelist: remove campos não declarados no DTO
  // forbidNonWhitelisted: retorna 400 se campos extras forem enviados
  // transform: converte payloads para instâncias dos DTOs declarados
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const port = process.env.APP_PORT ?? 3000;
  await app.listen(port);
  logger.log(`Servidor rodando em http://localhost:${port}/api/v1`);
  logger.log(`Health check: http://localhost:${port}/api/v1/health`);
}

void bootstrap();
