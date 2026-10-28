import { MatchLifecycleService } from '../src/modules/matches/match-lifecycle.service';
import {
  createTestApp,
  createUser,
  resetDatabase,
  TestContext,
} from './utils/test-app';
import { createMatch, getMatch, join, moveMatchToPast } from './utils/fixtures';

type User = { id: string; auth: string };

describe('Ciclo de vida e avaliações (e2e)', () => {
  let ctx: TestContext;
  let lifecycle: MatchLifecycleService;
  let organizer: User;
  let players: User[];

  beforeAll(async () => {
    ctx = await createTestApp();
    lifecycle = ctx.app.get(MatchLifecycleService);
  });

  beforeEach(async () => {
    await resetDatabase(ctx.dataSource);
    organizer = await createUser(ctx);
    players = [];
    for (let i = 0; i < 4; i++) players.push(await createUser(ctx));
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  // Partida 2x2 confirmada (4 jogadores) que já aconteceu e foi encerrada
  const playedMatch = async (): Promise<string> => {
    const { id } = await createMatch(ctx, organizer.auth);
    for (const p of players) await join(ctx, id, p.auth);
    await moveMatchToPast(ctx, id);
    await lifecycle.runLifecycle();
    return id;
  };

  const rate = (matchId: string, rater: User, ratedId: string) =>
    ctx
      .http()
      .post(`/api/v1/matches/${matchId}/ratings`)
      .set('Authorization', rater.auth)
      .send({ rated_id: ratedId, skill_vote: 'ABOVE', conduct_vote: 'UP' });

  describe('MatchLifecycleService', () => {
    it('encerra partidas confirmadas que já aconteceram', async () => {
      const id = await playedMatch();
      expect((await getMatch(ctx, id, organizer.auth)).status).toBe('CLOSED');
    });

    it('cancela partidas sem quórum quando o prazo de confirmação vence', async () => {
      const { id } = await createMatch(ctx, organizer.auth);
      await join(ctx, id, players[0].auth);
      // Prazo de confirmação vencido, partida ainda no futuro
      await ctx.dataSource.query(
        `UPDATE matches SET confirmation_deadline = NOW() - interval '1 minute' WHERE id = $1`,
        [id],
      );

      await lifecycle.runLifecycle();

      expect((await getMatch(ctx, id, organizer.auth)).status).toBe(
        'CANCELLED',
      );
      const [{ status }] = await ctx.dataSource.query(
        'SELECT status FROM match_players WHERE match_id = $1',
        [id],
      );
      expect(status).toBe('CANCELLED');
    });

    it('não mexe em partidas futuras', async () => {
      const { id } = await createMatch(ctx, organizer.auth);

      await lifecycle.runLifecycle();

      expect((await getMatch(ctx, id, organizer.auth)).status).toBe('OPEN');
    });
  });

  describe('avaliações', () => {
    it('não permite avaliar antes da partida acontecer', async () => {
      const { id } = await createMatch(ctx, organizer.auth);
      for (const p of players) await join(ctx, id, p.auth);

      await rate(id, players[0], players[1].id).expect(400);
    });

    it('fluxo completo: avaliar, bloquear duplicata e refletir nas estatísticas', async () => {
      const id = await playedMatch();
      const rated = players[3];

      // Três jogadores avaliam o mesmo colega
      for (const rater of players.slice(0, 3)) {
        await rate(id, rater, rated.id).expect(201);
      }

      // Uma avaliação por par por partida
      await rate(id, players[0], rated.id).expect(409);
      // Auto-avaliação proibida
      await rate(id, rated, rated.id).expect(400);

      const stats = await ctx
        .http()
        .get(`/api/v1/users/${rated.id}/stats`)
        .set('Authorization', players[0].auth)
        .expect(200);

      expect(stats.body.data).toEqual({
        total_matches: 1,
        total_ratings_received: 3,
        skill_votes: { below: 0, balanced: 0, above: 3 },
        conduct_votes: { up: 3, down: 0 },
        has_cancellation_badge: false,
      });
    });

    it('avaliações são cegas: cada um vê apenas as que deu', async () => {
      const id = await playedMatch();
      await rate(id, players[0], players[1].id).expect(201);

      const asRater = await ctx
        .http()
        .get(`/api/v1/matches/${id}/ratings`)
        .set('Authorization', players[0].auth)
        .expect(200);
      const asRated = await ctx
        .http()
        .get(`/api/v1/matches/${id}/ratings`)
        .set('Authorization', players[1].auth)
        .expect(200);

      expect(asRater.body.data).toHaveLength(1);
      expect(asRated.body.data).toHaveLength(0);
    });

    it('só quem jogou pode avaliar', async () => {
      const id = await playedMatch();
      const outsider = await createUser(ctx);

      await rate(id, outsider, players[0].id).expect(404);
    });

    it('fecha a janela de avaliação 24h após a partida', async () => {
      const id = await playedMatch();
      await moveMatchToPast(ctx, id, 25);

      await rate(id, players[0], players[1].id).expect(400);
    });
  });
});
