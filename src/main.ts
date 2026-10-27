import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { ValidationPipe, Logger } from '@nestjs/common';
import helmet from 'helmet';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const logger = new Logger('Bootstrap');

  // Confia no primeiro proxy (load balancer do Render). Sem isso, req.ip é o IP
  // do proxy e o ThrottlerGuard aplica um único limite para TODOS os usuários.
  app.set('trust proxy', 1);

  // Headers de segurança HTTP
  app.use(helmet());

  // CORS: aberto em desenvolvimento, restrito em produção.
  // Em produção, defina ALLOWED_ORIGINS com origens separadas por vírgula.
  // App mobile não precisa de CORS, mas web admin ou testes via browser precisam.
  const allowedOrigins = process.env.ALLOWED_ORIGINS?.split(',').map((o) =>
    o.trim(),
  );
  app.enableCors({
    origin:
      process.env.NODE_ENV === 'production' ? (allowedOrigins ?? []) : '*',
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
