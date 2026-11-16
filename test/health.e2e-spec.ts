import { createTestApp, TestContext } from './utils/test-app';

describe('Infra (e2e)', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  it('GET /health é público e responde no envelope padrão', async () => {
    const res = await ctx.http().get('/api/v1/health').expect(200);
    expect(res.body).toEqual({ data: { status: 'ok' } });
  });

  it('devolve x-request-id para correlacionar com os logs', async () => {
    const res = await ctx
      .http()
      .get('/api/v1/health')
      .set('x-request-id', 'teste-123')
      .expect(200);

    expect(res.headers['x-request-id']).toBe('teste-123');
  });

  it('rotas protegidas exigem token', async () => {
    const res = await ctx.http().get('/api/v1/users/me').expect(401);
    expect(res.body).toMatchObject({ statusCode: 401 });
  });

  it('não expõe as rotas de demo fora de AUTH_MODE=demo', async () => {
    await ctx
      .http()
      .get('/api/v1/demo/users')
      .set('Authorization', 'Bearer x')
      .expect(404);
  });

  it('serve a especificação OpenAPI com as rotas da API', async () => {
    const res = await ctx.http().get('/docs-json').expect(200);
    const body = res.body as { paths: Record<string, unknown> };
    expect(Object.keys(body.paths)).toEqual(
      expect.arrayContaining([
        '/api/v1/matches',
        '/api/v1/matches/{matchId}/players',
        '/api/v1/matches/{matchId}/ratings',
      ]),
    );
  });

  it('serve a interface do Swagger em /docs', async () => {
    await ctx.http().get('/docs').expect(200);
  });
});
