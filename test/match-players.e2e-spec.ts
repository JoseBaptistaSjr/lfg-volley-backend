import {
  createTestApp,
  createUser,
  resetDatabase,
  TestContext,
} from './utils/test-app';
import { createMatch, getMatch, join } from './utils/fixtures';

type User = { id: string; auth: string };

describe('Jogadores da partida (e2e)', () => {
  let ctx: TestContext;
  let organizer: User;
  let players: User[];
  let matchId: string;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(ctx.dataSource);
    organizer = await createUser(ctx);
    players = [];
    for (let i = 0; i < 6; i++) players.push(await createUser(ctx));
    // 2x2: mínimo 4, máximo 5
    matchId = (await createMatch(ctx, organizer.auth)).id;
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  const playersOf = async () => {
    const res = await ctx
      .http()
      .get(`/api/v1/matches/${matchId}/players`)
      .set('Authorization', organizer.auth)
      .expect(200);
    return res.body.data as Array<{
      user: { id: string };
      status: string;
      position: number | null;
      payment_status: string;
    }>;
  };

  it('confirma a partida ao atingir o mínimo e manda o excedente para a waitlist', async () => {
    for (const p of players.slice(0, 3)) await join(ctx, matchId, p.auth);
    expect((await getMatch(ctx, matchId, organizer.auth)).status).toBe('OPEN');

    // 4º jogador atinge o mínimo
    await join(ctx, matchId, players[3].auth);
    expect(await getMatch(ctx, matchId, organizer.auth)).toMatchObject({
      status: 'CONFIRMED',
      confirmed_count: 4,
    });

    // 5º ocupa a última vaga, 6º vai para a fila
    expect(await join(ctx, matchId, players[4].auth)).toMatchObject({
      status: 'CONFIRMED',
    });
    expect(await join(ctx, matchId, players[5].auth)).toMatchObject({
      status: 'WAITLIST',
      position: 1,
    });

    const list = await playersOf();
    expect(list.map((p) => p.status)).toEqual([
      'CONFIRMED',
      'CONFIRMED',
      'CONFIRMED',
      'CONFIRMED',
      'CONFIRMED',
      'WAITLIST',
    ]);
  });

  it('não permite entrar duas vezes', async () => {
    await join(ctx, matchId, players[0].auth);

    await ctx
      .http()
      .post(`/api/v1/matches/${matchId}/players`)
      .set('Authorization', players[0].auth)
      .expect(409);
  });

  it('não ultrapassa max_players com entradas simultâneas (lock pessimista)', async () => {
    const extra: User[] = [];
    for (let i = 0; i < 4; i++) extra.push(await createUser(ctx));

    // 10 jogadores tentam entrar ao mesmo tempo numa partida de 5 vagas
    const results = await Promise.all(
      [...players, ...extra].map((p) => join(ctx, matchId, p.auth)),
    );

    const confirmed = results.filter((r) => r.status === 'CONFIRMED');
    const waitlist = results
      .filter((r) => r.status === 'WAITLIST')
      .map((r) => r.position)
      .sort();

    expect(confirmed).toHaveLength(5);
    expect(waitlist).toEqual([1, 2, 3, 4, 5]);
  });

  it('promove o primeiro da waitlist quando um confirmado sai', async () => {
    for (const p of players) await join(ctx, matchId, p.auth);

    await ctx
      .http()
      .delete(`/api/v1/matches/${matchId}/players`)
      .set('Authorization', players[0].auth)
      .expect(200);

    const list = await playersOf();
    expect(list).toHaveLength(5);
    expect(list.every((p) => p.status === 'CONFIRMED')).toBe(true);
    expect(list.map((p) => p.user.id)).toContain(players[5].id);
  });

  it('volta a partida para OPEN quando cai abaixo do mínimo', async () => {
    for (const p of players.slice(0, 4)) await join(ctx, matchId, p.auth);

    await ctx
      .http()
      .delete(`/api/v1/matches/${matchId}/players`)
      .set('Authorization', players[0].auth)
      .expect(200);

    expect(await getMatch(ctx, matchId, organizer.auth)).toMatchObject({
      status: 'OPEN',
      confirmed_count: 3,
    });
  });

  it('conta furo (no-show) ao sair fora do prazo de cancelamento', async () => {
    // Partida em 1h com prazo de cancelamento de 2h → já está fora do prazo
    const soon = new Date(Date.now() + 3600 * 1000);
    const late = await createMatch(ctx, organizer.auth, {
      scheduled_at: soon.toISOString(),
      confirmation_deadline: new Date(
        soon.getTime() - 1800 * 1000,
      ).toISOString(),
      cancel_deadline_hours: 2,
    });
    await join(ctx, late.id, players[0].auth);

    await ctx
      .http()
      .delete(`/api/v1/matches/${late.id}/players`)
      .set('Authorization', players[0].auth)
      .expect(200);

    const [{ no_show_count }] = await ctx.dataSource.query(
      'SELECT no_show_count FROM users WHERE id = $1',
      [players[0].id],
    );
    expect(no_show_count).toBe(1);
  });

  it('mostra Pix e grupo de WhatsApp apenas para confirmados', async () => {
    await join(ctx, matchId, players[0].auth);
    const outsider = players[1];

    expect(await getMatch(ctx, matchId, players[0].auth)).toMatchObject({
      pix_key: 'pix@falta1.dev',
      whatsapp_group_url: 'https://chat.whatsapp.com/abc123',
    });
    expect(await getMatch(ctx, matchId, outsider.auth)).toMatchObject({
      pix_key: null,
      whatsapp_group_url: null,
    });
  });

  describe('gestão do organizador', () => {
    it('alterna o pagamento, remove jogador e promove da waitlist', async () => {
      for (const p of players) await join(ctx, matchId, p.auth);
      const target = players[0];

      const paid = await ctx
        .http()
        .patch(`/api/v1/matches/${matchId}/players/${target.id}/payment`)
        .set('Authorization', organizer.auth)
        .expect(200);
      expect(paid.body.data.payment_status).toBe('PAID');

      await ctx
        .http()
        .delete(`/api/v1/matches/${matchId}/players/${target.id}`)
        .set('Authorization', organizer.auth)
        .expect(200);

      const list = await playersOf();
      expect(list.map((p) => p.user.id)).not.toContain(target.id);
      // O 6º jogador foi promovido automaticamente para a vaga aberta
      expect(list.find((p) => p.user.id === players[5].id)?.status).toBe(
        'CONFIRMED',
      );
    });

    it('impede que jogadores executem ações de organizador', async () => {
      await join(ctx, matchId, players[0].auth);

      await ctx
        .http()
        .delete(`/api/v1/matches/${matchId}/players/${players[0].id}`)
        .set('Authorization', players[1].auth)
        .expect(403);
    });

    it('cancelar a partida cancela todas as inscrições', async () => {
      for (const p of players.slice(0, 3)) await join(ctx, matchId, p.auth);

      await ctx
        .http()
        .delete(`/api/v1/matches/${matchId}`)
        .set('Authorization', organizer.auth)
        .expect(200);

      expect(await playersOf()).toHaveLength(0);
      await ctx
        .http()
        .post(`/api/v1/matches/${matchId}/players`)
        .set('Authorization', players[4].auth)
        .expect(400);
    });
  });
});
