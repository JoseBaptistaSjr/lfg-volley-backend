import { TestContext } from './test-app';

// Ponto de referência: Av. Paulista, São Paulo
export const SAO_PAULO = { latitude: -23.5614, longitude: -46.6559 };
// ~3 km de distância do ponto de referência
export const NEARBY = { latitude: -23.5874, longitude: -46.6576 };
// Rio de Janeiro — fora de qualquer raio de busca a partir de SP
export const RIO = { latitude: -22.9068, longitude: -43.1729 };

const HOUR = 60 * 60 * 1000;

// Payload válido de partida 2x2 (mínimo 4, máximo 5) daqui a 3 dias.
export function matchPayload(overrides: Record<string, unknown> = {}) {
  const scheduled = new Date(Date.now() + 72 * HOUR);
  return {
    title: 'Vôlei de quinta',
    modality: 'V2',
    location_name: 'Quadra do Ibirapuera',
    location_address: 'Av. Pedro Álvares Cabral, São Paulo',
    ...SAO_PAULO,
    scheduled_at: scheduled.toISOString(),
    confirmation_deadline: new Date(
      scheduled.getTime() - 24 * HOUR,
    ).toISOString(),
    min_players: 4,
    max_players: 5,
    cost_per_player: 15,
    pix_key: 'pix@falta1.dev',
    whatsapp_group_url: 'https://chat.whatsapp.com/abc123',
    ...overrides,
  };
}

export async function createMatch(
  ctx: TestContext,
  auth: string,
  overrides: Record<string, unknown> = {},
): Promise<{ id: string; status: string }> {
  const res = await ctx
    .http()
    .post('/api/v1/matches')
    .set('Authorization', auth)
    .send(matchPayload(overrides))
    .expect(201);
  return (res.body as { data: { id: string; status: string } }).data;
}

export async function join(ctx: TestContext, matchId: string, auth: string) {
  const res = await ctx
    .http()
    .post(`/api/v1/matches/${matchId}/players`)
    .set('Authorization', auth)
    .expect(201);
  return (res.body as { data: { status: string; position: number | null } })
    .data;
}

export async function getMatch(
  ctx: TestContext,
  matchId: string,
  auth: string,
) {
  const res = await ctx
    .http()
    .get(`/api/v1/matches/${matchId}`)
    .set('Authorization', auth)
    .expect(200);
  return (
    res.body as {
      data: {
        status: string;
        confirmed_count: number;
        pix_key: string | null;
        whatsapp_group_url: string | null;
      };
    }
  ).data;
}

// Move a partida para o passado direto no banco — simula a passagem do tempo.
export async function moveMatchToPast(
  ctx: TestContext,
  matchId: string,
  hoursAgo = 2,
): Promise<void> {
  await ctx.dataSource.query(
    `UPDATE matches
       SET scheduled_at = NOW() - make_interval(hours => $2),
           confirmation_deadline = NOW() - make_interval(hours => $2 + 24)
     WHERE id = $1`,
    [matchId, hoursAgo],
  );
}
