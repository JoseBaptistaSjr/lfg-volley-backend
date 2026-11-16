import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { IS_PUBLIC_KEY } from '../../src/common/decorators/public.decorator';
import { SupabaseAuthGuard } from '../../src/common/guards/supabase-auth.guard';
import { IAuthUser } from '../../src/common/types/auth-user.interface';

// Substitui o SupabaseAuthGuard nos E2E: o token é o próprio id do usuário
// ("Bearer <uuid>"), sem chamada de rede ao Supabase. O restante do
// pipeline (pipes, interceptors, filters, banco) é o real.
@Injectable()
class FakeAuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context
      .switchToHttp()
      .getRequest<{ headers: { authorization?: string }; user: IAuthUser }>();
    const [type, id] = req.headers.authorization?.split(' ') ?? [];
    if (type !== 'Bearer' || !id) {
      throw new UnauthorizedException('Token de autenticação não fornecido');
    }

    req.user = {
      id,
      email: `${id}@e2e.test`,
      name: `Jogador ${id.slice(0, 4)}`,
      avatar_url: null,
    };
    return true;
  }
}

export interface TestContext {
  app: NestExpressApplication;
  dataSource: DataSource;
  http: () => ReturnType<typeof request>;
}

export async function createTestApp(): Promise<TestContext> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(SupabaseAuthGuard)
    .useClass(FakeAuthGuard)
    .compile();

  const app = moduleRef.createNestApplication<NestExpressApplication>({
    logger: false,
  });
  configureApp(app);
  await app.init();

  return {
    app,
    dataSource: app.get(DataSource),
    http: () => request(app.getHttpServer() as App),
  };
}

// Limpa todas as tabelas do app entre testes (mantém o schema).
export async function resetDatabase(dataSource: DataSource): Promise<void> {
  await dataSource.query(
    'TRUNCATE ratings, match_players, alerts, push_tokens, matches, users CASCADE',
  );
}

// Cria um usuário via GET /users/me (fluxo real de primeiro login)
// e devolve o header de autorização para usar nas requests.
export async function createUser(
  ctx: TestContext,
): Promise<{ id: string; auth: string }> {
  const id = randomUUID();
  const auth = `Bearer ${id}`;
  await ctx
    .http()
    .get('/api/v1/users/me')
    .set('Authorization', auth)
    .expect(200);
  return { id, auth };
}
