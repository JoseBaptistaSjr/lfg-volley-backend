import { Column, Entity, JoinColumn, ManyToOne, RelationId } from 'typeorm';
import { AbstractEntity } from './abstract.entity';
import { User } from './user.entity';
import { MatchStatus, Modality } from '../../common/types/enums/match.enums';
import { PlayerLevel } from '../../common/types/enums/user.enums';

// Entidade Match. Estende AbstractEntity (id UUID gerado pelo banco,
// created_at, updated_at). Localização armazenada como colunas separadas
// DECIMAL(10,7) — PostGIS é usado apenas nas queries de busca por raio.
@Entity('matches')
export class Match extends AbstractEntity {
  @ManyToOne(() => User, { nullable: false, eager: false })
  @JoinColumn({ name: 'organizer_id' })
  organizer: User;

  // Armazena apenas o ID sem carregar a relação completa quando não necessário
  @RelationId((match: Match) => match.organizer)
  organizer_id: string;

  @Column({ nullable: true, type: 'varchar' })
  title: string | null;

  @Column({ type: 'enum', enum: Modality })
  modality: Modality;

  @Column()
  location_name: string;

  @Column()
  location_address: string;

  @Column({ nullable: true, type: 'varchar' })
  location_url: string | null;

  // transformer: pg retorna DECIMAL como string — converter para number no read.
  // Longitude primeiro na ordem de armazenamento — ST_MakePoint(longitude, latitude)
  @Column({
    type: 'decimal',
    precision: 10,
    scale: 7,
    transformer: { from: (v: string) => parseFloat(v), to: (v: number) => v },
  })
  latitude: number;

  @Column({
    type: 'decimal',
    precision: 10,
    scale: 7,
    transformer: { from: (v: string) => parseFloat(v), to: (v: number) => v },
  })
  longitude: number;

  @Column({ type: 'timestamptz' })
  scheduled_at: Date;

  @Column({ type: 'int' })
  min_players: number;

  @Column({ type: 'int' })
  max_players: number;

  @Column({ type: 'enum', enum: PlayerLevel, nullable: true })
  level_filter: PlayerLevel | null;

  @Column({
    type: 'decimal',
    precision: 10,
    scale: 2,
    nullable: true,
    transformer: {
      from: (v: string | null) => (v !== null ? parseFloat(v) : null),
      to: (v: number | null) => v,
    },
  })
  cost_per_player: number | null;

  @Column({ nullable: true, type: 'varchar' })
  pix_key: string | null;

  // Visível apenas para jogadores CONFIRMED — filtrado no service
  @Column({ nullable: true, type: 'varchar' })
  whatsapp_group_url: string | null;

  @Column({ type: 'timestamptz' })
  confirmation_deadline: Date;

  @Column({ type: 'int', default: 2 })
  cancel_deadline_hours: number;

  @Column({ type: 'enum', enum: MatchStatus, default: MatchStatus.OPEN })
  status: MatchStatus;
}
