import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  RelationId,
} from 'typeorm';
import { AbstractEntity } from './abstract.entity';
import { Match } from './match.entity';
import { User } from './user.entity';
import {
  MatchPlayerStatus,
  PaymentStatus,
} from '../../common/types/enums/match.enums';

// Entidade que representa a participação de um jogador em uma partida.
// UNIQUE(match_id, user_id) é garantido pela constraint do banco.
// 'position' é posição na FILA DE ESPERA (waitlist), NÃO posição de jogo.
@Entity('match_players')
export class MatchPlayer extends AbstractEntity {
  @ManyToOne(() => Match, { nullable: false, eager: false })
  @JoinColumn({ name: 'match_id' })
  match: Match;

  @RelationId((mp: MatchPlayer) => mp.match)
  match_id: string;

  @ManyToOne(() => User, { nullable: false, eager: false })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @RelationId((mp: MatchPlayer) => mp.user)
  user_id: string;

  @Column({
    type: 'enum',
    enum: MatchPlayerStatus,
    enumName: 'match_player_status_enum',
  })
  status: MatchPlayerStatus;

  @Column({
    type: 'enum',
    enum: PaymentStatus,
    enumName: 'payment_status_enum',
    default: PaymentStatus.PENDING,
  })
  payment_status: PaymentStatus;

  // Posição na fila de espera (waitlist). NÃO é posição de jogo.
  // null quando status é CONFIRMED. Número inteiro sequencial quando WAITLIST.
  @Column({ type: 'int', nullable: true })
  position: number | null;
}
