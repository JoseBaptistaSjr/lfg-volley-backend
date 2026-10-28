import {
  createTestApp,
  createUser,
  resetDatabase,
  TestContext,
} from './utils/test-app';
import {
  createMatch,
  matchPayload,
  moveMatchToPast,
  NEARBY,
  RIO,
  SAO_PAULO,
} from './utils/fixtures';

describe('Partidas (e2e)', () => {
  let ctx: TestContext;
  let organizer: { id: string; auth: string };

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(ctx.dataSource);
    organizer = await createUser(ctx);
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  describe('POST /matches', () => {
    it('cria a partida como OPEN com o usuário como organizador', async () => {
      const res = await ctx
        .http()
        .post('/api/v1/matches')
        .set('Authorization', organizer.auth)
        .send(matchPayload())
        .expect(201);

      expect(res.body.data).toMatchObject({
        status: 'OPEN',
        modality: 'V2',
        confirmed_count: 0,
        organizer: { id: organizer.id },
        // Organizador sempre vê os campos sensíveis
        pix_key: 'pix@falta1.dev',
      });
      // E-mail do organizador nunca é exposto
      expect(res.body.data.organizer.email).toBeUndefined();
    });

    it.each([
      ['min_players abaixo da modalidade', { min_players: 3 }],
      ['max_players menor que min_players', { min_players: 6, max_players: 5 }],
      ['data no passado', { scheduled_at: '2020-01-01T10:00:00Z' }],
      ['link de WhatsApp inválido', { whatsapp_group_url: 'https://evil.com' }],
      ['campo não declarado no DTO', { organizer_id: 'hack' }],
    ])('retorna 400 para %s', async (_label, overrides) => {
      const res = await ctx
        .http()
        .post('/api/v1/matches')
        .set('Authorization', organizer.auth)
        .send(matchPayload(overrides))
        .expect(400);

      expect(res.body).toMatchObject({ statusCode: 400 });
    });

    it('exige que o perfil exista (GET /users/me) antes de criar', async () => {
      await ctx
        .http()
        .post('/api/v1/matches')
        .set('Authorization', 'Bearer 7b0b8b4e-0000-4000-8000-000000000000')
        .send(matchPayload())
        .expect(400);
    });
  });

  describe('GET /matches (busca geoespacial)', () => {
    it('retorna partidas dentro do raio e ignora as de fora', async () => {
      const near = await createMatch(ctx, organizer.auth, NEARBY);
      await createMatch(ctx, organizer.auth, RIO);

      const res = await ctx
        .http()
        .get('/api/v1/matches')
        .query({ ...SAO_PAULO, radius_km: 10 })
        .set('Authorization', organizer.auth)
        .expect(200);

      expect(res.body.meta).toEqual({ page: 1, limit: 20, total: 1 });
      expect(res.body.data.map((m: { id: string }) => m.id)).toEqual([near.id]);
    });

    it('respeita o raio informado', async () => {
      await createMatch(ctx, organizer.auth, NEARBY); // ~3 km

      const res = await ctx
        .http()
        .get('/api/v1/matches')
        .query({ ...SAO_PAULO, radius_km: 1 })
        .set('Authorization', organizer.auth)
        .expect(200);

      expect(res.body.data).toHaveLength(0);
    });

    it('não lista partidas que já aconteceram nem canceladas', async () => {
      const past = await createMatch(ctx, organizer.auth);
      await moveMatchToPast(ctx, past.id);
      const cancelled = await createMatch(ctx, organizer.auth);
      await ctx
        .http()
        .delete(`/api/v1/matches/${cancelled.id}`)
        .set('Authorization', organizer.auth)
        .expect(200);
      const upcoming = await createMatch(ctx, organizer.auth);

      const res = await ctx
        .http()
        .get('/api/v1/matches')
        .query(SAO_PAULO)
        .set('Authorization', organizer.auth)
        .expect(200);

      expect(res.body.data.map((m: { id: string }) => m.id)).toEqual([
        upcoming.id,
      ]);
    });

    it('pagina os resultados ordenados pela data', async () => {
      for (let day = 3; day >= 1; day--) {
        const scheduled = new Date(Date.now() + day * 24 * 3600 * 1000);
        await createMatch(ctx, organizer.auth, {
          title: `Dia ${day}`,
          scheduled_at: scheduled.toISOString(),
          confirmation_deadline: new Date(
            scheduled.getTime() - 3600 * 1000,
          ).toISOString(),
        });
      }

      const res = await ctx
        .http()
        .get('/api/v1/matches')
        .query({ ...SAO_PAULO, page: 2, limit: 2 })
        .set('Authorization', organizer.auth)
        .expect(200);

      expect(res.body.meta).toEqual({ page: 2, limit: 2, total: 3 });
      expect(res.body.data.map((m: { title: string }) => m.title)).toEqual([
        'Dia 3',
      ]);
    });
  });

  describe('PATCH /matches/:id', () => {
    it('atualiza campos e permite limpar campos opcionais com null', async () => {
      const match = await createMatch(ctx, organizer.auth);

      const res = await ctx
        .http()
        .patch(`/api/v1/matches/${match.id}`)
        .set('Authorization', organizer.auth)
        .send({ title: 'Novo título', pix_key: null })
        .expect(200);

      expect(res.body.data).toMatchObject({
        title: 'Novo título',
        pix_key: null,
      });
    });

    it('retorna 400 (não 500) ao enviar null em campo obrigatório', async () => {
      const match = await createMatch(ctx, organizer.auth);

      await ctx
        .http()
        .patch(`/api/v1/matches/${match.id}`)
        .set('Authorization', organizer.auth)
        .send({ location_name: null })
        .expect(400);
    });

    it('retorna 403 para quem não é o organizador', async () => {
      const match = await createMatch(ctx, organizer.auth);
      const other = await createUser(ctx);

      await ctx
        .http()
        .patch(`/api/v1/matches/${match.id}`)
        .set('Authorization', other.auth)
        .send({ title: 'Invasão' })
        .expect(403);
    });
  });
});
