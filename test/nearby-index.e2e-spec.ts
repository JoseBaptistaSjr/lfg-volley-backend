import { MatchesService } from '../src/modules/matches/matches.service';
import { ListMatchesQueryDto } from '../src/modules/matches/dto/list-matches-query.dto';
import { createTestApp, TestContext } from './utils/test-app';
import { SAO_PAULO } from './utils/fixtures';

// O índice de expressão só é usado se a query tiver exatamente a mesma
// expressão. Este teste quebra se a query ou a migration divergirem.
// enable_seqscan=off: em tabela pequena o planner preferiria seq scan.
describe('Índice espacial da busca por raio (e2e)', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  it('a query gerada pelo service usa idx_matches_location', async () => {
    const service = ctx.app.get(MatchesService);
    const [sql, params] = service
      .buildNearbyQuery({
        ...SAO_PAULO,
        radius_km: 10,
      } as ListMatchesQueryDto)
      .getQueryAndParameters();

    const plan = await ctx.dataSource.transaction(async (manager) => {
      await manager.query('SET LOCAL enable_seqscan = off');
      return manager.query<Array<{ 'QUERY PLAN': string }>>(
        `EXPLAIN ${sql}`,
        params,
      );
    });

    const text = plan.map((row) => row['QUERY PLAN']).join('\n');
    expect(text).toContain('idx_matches_location');
  });
});
