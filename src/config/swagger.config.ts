import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { isDemoAuth } from './auth-mode';

// Documentação OpenAPI servida em /docs (JSON em /docs-json).
// Schemas dos DTOs e descrições dos endpoints são gerados pelo plugin do
// @nestjs/swagger (nest-cli.json) a partir dos tipos e dos comentários.
// Desligar em produção com SWAGGER_ENABLED=false se não quiser expor.
export function setupSwagger(app: INestApplication): void {
  if (process.env.SWAGGER_ENABLED === 'false') return;

  const config = new DocumentBuilder()
    .setTitle('Falta 1 API')
    .setDescription(
      'API REST do Falta 1 (LFG Volley) — matchmaking de vôlei amador. ' +
        'Todas as rotas, exceto /health, exigem o JWT do Supabase Auth no ' +
        'header Authorization. Respostas de sucesso vêm no envelope { data, meta? }.' +
        (isDemoAuth()
          ? ' MODO DEMO: use como token o id de um jogador de GET /api/v1/demo/users.'
          : ''),
    )
    .setVersion('1.0')
    .addBearerAuth({
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'JWT',
      description: 'access_token da sessão do Supabase Auth',
    })
    .addSecurityRequirements('bearer')
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('docs', app, document, {
    customSiteTitle: 'Falta 1 API',
    swaggerOptions: { persistAuthorization: true },
  });
}
