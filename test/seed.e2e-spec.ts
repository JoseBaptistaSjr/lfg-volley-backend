import { runDemoSeed } from '../src/database/seeds/demo.seed';
import { DEMO_USERS } from '../src/database/seeds/demo-users';
import { matchPayload } from './utils/fixtures';
import { createTestApp, resetDatabase, TestContext } from './utils/test-app';

describe('Seed de demo (e2e)', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestApp();
    await resetDatabase(ctx.dataSource);
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  it('é idempotente e respeita as regras de vagas e quórum', async () => {
    await runDemoSeed(ctx.dataSource);
    await runDemoSeed(ctx.dataSource);

    const rows = await ctx.dataSource.query<
      Array<{
        status: string;
        min_players: number;
        max_players: number;
        confirmed: number;
        waitlist: number;
      }>
    >(`
      SELECT m.status, m.min_players, m.max_players,
        COUNT(*) FILTER (WHERE mp.status = 'CONFIRMED')::int AS confirmed,
        COUNT(*) FILTER (WHERE mp.status = 'WAITLIST')::int AS waitlist
      FROM matches m
      LEFT JOIN match_players mp ON mp.match_id = m.id
      GROUP BY m.id
    `);

    expect(rows).toHaveLength(6);
    for (const m of rows) {
      expect(m.confirmed).toBeLessThanOrEqual(m.max_players);
      if (m.status === 'OPEN') expect(m.confirmed).toBeLessThan(m.min_players);
      if (m.status === 'CONFIRMED') {
        expect(m.confirmed).toBeGreaterThanOrEqual(m.min_players);
      }
      // Waitlist só existe quando a partida está lotada
      if (m.waitlist > 0) expect(m.confirmed).toBe(m.max_players);
    }
  });

  it('roda de novo depois da demo ser usada, limpando o que foi criado', async () => {
    await runDemoSeed(ctx.dataSource);
    const [organizer, player] = DEMO_USERS;

    // Partida criada e inscrição feita durante o uso da demo
    const match = await ctx
      .http()
      .post('/api/v1/matches')
      .set('Authorization', `Bearer ${organizer.id}`)
      .send(matchPayload())
      .expect(201);
    await ctx
      .http()
      .post(`/api/v1/matches/${match.body.data.id}/players`)
      .set('Authorization', `Bearer ${player.id}`)
      .expect(201);

    await runDemoSeed(ctx.dataSource);

    const [{ count }] = await ctx.dataSource.query<Array<{ count: number }>>(
      'SELECT COUNT(*)::int AS count FROM matches',
    );
    expect(count).toBe(6);
  });
});
