import { Logger } from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import dataSource from '../../config/typeorm-cli.config';
import { User } from '../entities/user.entity';
import { Match } from '../entities/match.entity';
import { MatchPlayer } from '../entities/match-player.entity';
import { Rating } from '../entities/rating.entity';
import {
  MatchPlayerStatus,
  MatchStatus,
  Modality,
  PaymentStatus,
} from '../../common/types/enums/match.enums';
import {
  PlayerLevel,
  PlayerPosition,
} from '../../common/types/enums/user.enums';
import { ConductVote, SkillVote } from '../../common/types/enums/rating.enums';

// Seed de demonstração: jogadores e partidas em São Paulo cobrindo todos os
// estados do produto (aberta, confirmada, lotada com waitlist, encerrada com
// avaliações e cancelada). Datas relativas a "agora" — rodar de novo atualiza.
//
// Idempotente: IDs fixos; dados de demo anteriores são apagados antes.
// Usuários de demo não têm conta no Supabase Auth (não fazem login).
// SEED_USER_ID (opcional): id do seu usuário real (após o primeiro login),
// que é inscrito em algumas partidas para popular "Minhas partidas".
//
//   npm run seed:demo

const logger = new Logger('DemoSeed');
const HOUR = 60 * 60 * 1000;
const at = (hoursFromNow: number) => new Date(Date.now() + hoursFromNow * HOUR);

const userId = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const matchId = (n: number) =>
  `00000000-0000-4000-9000-${String(n).padStart(12, '0')}`;

const NAMES = [
  'Ana Souza',
  'Bruno Lima',
  'Carla Mendes',
  'Diego Rocha',
  'Elisa Prado',
  'Felipe Costa',
  'Gabi Nunes',
  'Henrique Alves',
  'Isabela Ramos',
  'João Pedro',
  'Karina Duarte',
  'Lucas Martins',
  'Marina Teles',
  'Nicolas Freitas',
  'Olívia Campos',
  'Paulo Viana',
];
const LEVELS = [
  PlayerLevel.BEGINNER,
  PlayerLevel.INTERMEDIATE,
  PlayerLevel.INTERMEDIATE,
  PlayerLevel.ADVANCED,
];
const POSITIONS = Object.values(PlayerPosition);

const DEMO_USER_IDS = NAMES.map((_, i) => userId(i + 1));

interface MatchSeed {
  n: number;
  title: string;
  modality: Modality;
  location_name: string;
  location_address: string;
  latitude: number;
  longitude: number;
  scheduledIn: number; // horas a partir de agora (negativo = passado)
  min: number;
  max: number;
  status: MatchStatus;
  confirmed: number; // quantos jogadores de demo confirmados
  waitlist?: number;
  level?: PlayerLevel;
  cost?: number;
}

const MATCHES: MatchSeed[] = [
  {
    n: 1,
    title: 'Dupla na areia — Ibirapuera',
    modality: Modality.V2,
    location_name: 'Quadras de areia do Ibirapuera',
    location_address: 'Av. Pedro Álvares Cabral, s/n — Vila Mariana',
    latitude: -23.5874,
    longitude: -46.6576,
    scheduledIn: 26,
    min: 4,
    max: 6,
    status: MatchStatus.OPEN,
    confirmed: 2,
  },
  {
    n: 2,
    title: '6x6 de quinta no SESC',
    modality: Modality.V6,
    location_name: 'SESC Pompeia',
    location_address: 'R. Clélia, 93 — Pompeia',
    latitude: -23.5256,
    longitude: -46.6835,
    scheduledIn: 72,
    min: 12,
    max: 14,
    status: MatchStatus.CONFIRMED,
    confirmed: 13,
    level: PlayerLevel.INTERMEDIATE,
    cost: 20,
  },
  {
    n: 3,
    title: '4x4 no Villa-Lobos',
    modality: Modality.V4,
    location_name: 'Parque Villa-Lobos',
    location_address: 'Av. Prof. Fonseca Rodrigues, 2001 — Alto de Pinheiros',
    latitude: -23.5466,
    longitude: -46.7223,
    scheduledIn: 50,
    min: 8,
    max: 10,
    status: MatchStatus.CONFIRMED,
    confirmed: 10,
    waitlist: 3,
    cost: 10,
  },
  {
    n: 4,
    title: '3x3 na Aclimação',
    modality: Modality.V3,
    location_name: 'Parque da Aclimação',
    location_address: 'R. Muniz de Souza, 1119 — Aclimação',
    latitude: -23.5719,
    longitude: -46.6299,
    scheduledIn: -20,
    min: 6,
    max: 8,
    status: MatchStatus.CLOSED,
    confirmed: 7,
  },
  {
    n: 5,
    title: 'Iniciantes no Parque do Povo',
    modality: Modality.V4,
    location_name: 'Parque do Povo',
    location_address: 'Av. Henrique Chamma, 420 — Itaim Bibi',
    latitude: -23.5868,
    longitude: -46.6869,
    scheduledIn: 120,
    min: 8,
    max: 12,
    status: MatchStatus.OPEN,
    confirmed: 5,
    level: PlayerLevel.BEGINNER,
  },
  {
    n: 6,
    title: 'Racha de domingo',
    modality: Modality.V6,
    location_name: 'Clube Escola Pacaembu',
    location_address: 'Praça Charles Miller, s/n — Pacaembu',
    latitude: -23.5469,
    longitude: -46.6653,
    scheduledIn: 96,
    min: 12,
    max: 12,
    status: MatchStatus.CANCELLED,
    confirmed: 0,
  },
];

async function clearDemoData(manager: EntityManager): Promise<void> {
  const matchIds = MATCHES.map((m) => matchId(m.n));
  await manager.delete(Rating, { match: { id: In(matchIds) } });
  await manager.delete(MatchPlayer, { match: { id: In(matchIds) } });
  await manager.delete(Match, { id: In(matchIds) });
  await manager.delete(User, { id: In(DEMO_USER_IDS) });
}

async function seedUsers(manager: EntityManager): Promise<void> {
  await manager.insert(
    User,
    NAMES.map((name, i) => ({
      id: DEMO_USER_IDS[i],
      email: `demo${i + 1}@falta1.dev`,
      name,
      avatar_url: `https://i.pravatar.cc/150?u=falta1-${i + 1}`,
      city: 'São Paulo',
      self_level: LEVELS[i % LEVELS.length],
      positions: [POSITIONS[i % POSITIONS.length]],
      // Alguns jogadores com histórico de furos → badge "Costuma cancelar"
      no_show_count: i === 5 ? 3 : i % 4 === 0 ? 1 : 0,
    })),
  );
}

async function seedMatches(
  manager: EntityManager,
  realUserId: string | undefined,
): Promise<void> {
  for (const seed of MATCHES) {
    const scheduled = at(seed.scheduledIn);
    // Organizador rotativo entre os jogadores de demo
    const organizerId = DEMO_USER_IDS[seed.n % DEMO_USER_IDS.length];

    await manager.insert(Match, {
      id: matchId(seed.n),
      organizer: { id: organizerId },
      title: seed.title,
      modality: seed.modality,
      location_name: seed.location_name,
      location_address: seed.location_address,
      location_url: `https://maps.google.com/?q=${seed.latitude},${seed.longitude}`,
      latitude: seed.latitude,
      longitude: seed.longitude,
      scheduled_at: scheduled,
      confirmation_deadline: new Date(scheduled.getTime() - 12 * HOUR),
      min_players: seed.min,
      max_players: seed.max,
      level_filter: seed.level ?? null,
      cost_per_player: seed.cost ?? null,
      pix_key: seed.cost ? 'pix@falta1.dev' : null,
      whatsapp_group_url: 'https://chat.whatsapp.com/falta1demo',
      cancel_deadline_hours: 2,
      status: seed.status,
    });

    // Jogadores: todos menos o organizador, na ordem da lista
    const pool = DEMO_USER_IDS.filter((id) => id !== organizerId);
    const confirmed = pool.slice(0, seed.confirmed);
    const waitlist = pool.slice(
      seed.confirmed,
      seed.confirmed + (seed.waitlist ?? 0),
    );

    const rows = [
      ...confirmed.map((id, i) => ({
        match: { id: matchId(seed.n) },
        user: { id },
        status: MatchPlayerStatus.CONFIRMED,
        payment_status:
          i % 3 === 0 ? PaymentStatus.PENDING : PaymentStatus.PAID,
        position: null,
      })),
      ...waitlist.map((id, i) => ({
        match: { id: matchId(seed.n) },
        user: { id },
        status: MatchPlayerStatus.WAITLIST,
        payment_status: PaymentStatus.PENDING,
        position: i + 1,
      })),
    ];

    // Usuário real: confirmado nas partidas abertas que ainda têm vaga
    if (
      realUserId &&
      seed.status === MatchStatus.OPEN &&
      rows.length < seed.max
    ) {
      rows.push({
        match: { id: matchId(seed.n) },
        user: { id: realUserId },
        status: MatchPlayerStatus.CONFIRMED,
        payment_status: PaymentStatus.PENDING,
        position: null,
      });
    }

    if (rows.length > 0) await manager.insert(MatchPlayer, rows);

    if (seed.status === MatchStatus.CLOSED) {
      await seedRatings(manager, matchId(seed.n), confirmed);
    }
  }
}

// Avaliações da partida encerrada: cada jogador avalia os dois seguintes.
async function seedRatings(
  manager: EntityManager,
  id: string,
  players: string[],
): Promise<void> {
  const skill = [SkillVote.BALANCED, SkillVote.ABOVE, SkillVote.BELOW];
  const ratings = players.flatMap((rater, i) =>
    [1, 2].map((offset) => ({
      match: { id },
      rater: { id: rater },
      rated: { id: players[(i + offset) % players.length] },
      skill_vote: skill[(i + offset) % skill.length],
      conduct_vote: (i + offset) % 5 === 0 ? ConductVote.DOWN : ConductVote.UP,
    })),
  );
  await manager.insert(Rating, ratings);
}

export async function runDemoSeed(ds: DataSource): Promise<void> {
  const realUserId = process.env.SEED_USER_ID;

  await ds.transaction(async (manager) => {
    if (realUserId) {
      const exists = await manager.exists(User, { where: { id: realUserId } });
      if (!exists) {
        throw new Error(
          `SEED_USER_ID ${realUserId} não existe em users — faça login no app antes.`,
        );
      }
    }

    await clearDemoData(manager);
    await seedUsers(manager);
    await seedMatches(manager, realUserId);
  });

  logger.log(
    `Seed de demo aplicado: ${NAMES.length} jogadores, ${MATCHES.length} partidas` +
      (realUserId ? ` (usuário ${realUserId} inscrito)` : ''),
  );
}

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production' && !process.env.SEED_FORCE) {
    throw new Error(
      'Seed de demo bloqueado em produção. Defina SEED_FORCE=true para forçar.',
    );
  }

  await dataSource.initialize();
  try {
    await runDemoSeed(dataSource);
  } finally {
    await dataSource.destroy();
  }
}

if (require.main === module) {
  main().catch((error: Error) => {
    logger.error(error.message);
    process.exit(1);
  });
}
