import {
  PlayerLevel,
  PlayerPosition,
} from '../../common/types/enums/user.enums';

// Jogadores fictícios do seed de demonstração. Em AUTH_MODE=demo, são os
// únicos usuários aceitos pelo DemoAuthGuard.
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

export const DEMO_USERS = NAMES.map((name, i) => ({
  id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
  email: `demo${i + 1}@falta1.dev`,
  name,
  avatar_url: `https://i.pravatar.cc/150?u=falta1-${i + 1}`,
  self_level: LEVELS[i % LEVELS.length],
  positions: [POSITIONS[i % POSITIONS.length]],
}));
