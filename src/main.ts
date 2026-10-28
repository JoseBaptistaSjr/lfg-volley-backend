import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Logger } from '@nestjs/common';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const logger = new Logger('Bootstrap');

  configureApp(app);

  // PORT é injetado por plataformas como o Render; APP_PORT é o padrão local
  const port = process.env.PORT ?? process.env.APP_PORT ?? 3000;
  await app.listen(port);
  logger.log(`Servidor rodando em http://localhost:${port}/api/v1`);
  logger.log(`Health check: http://localhost:${port}/api/v1/health`);
  logger.log(`Documentação: http://localhost:${port}/docs`);
}

void bootstrap();
