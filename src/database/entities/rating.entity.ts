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
import { SkillVote, ConductVote } from '../../common/types/enums/rating.enums';

// Avaliação pós-partida. Uma por par (match, rater, rated).
// Restrições: UNIQUE(match_id, rater_id, rated_id) e CHECK(rater_id != rated_id)
// garantidas no banco. Validações equivalentes no service para mensagens legíveis.
@Entity('ratings')
export class Rating extends AbstractEntity {
  @ManyToOne(() => Match, { nullable: false, eager: false })
  @JoinColumn({ name: 'match_id' })
  match: Match;

  @RelationId((r: Rating) => r.match)
  match_id: string;

  @ManyToOne(() => User, { nullable: false, eager: false })
  @JoinColumn({ name: 'rater_id' })
  rater: User;

  @RelationId((r: Rating) => r.rater)
  rater_id: string;

  @ManyToOne(() => User, { nullable: false, eager: false })
  @JoinColumn({ name: 'rated_id' })
  rated: User;

  @RelationId((r: Rating) => r.rated)
  rated_id: string;

  @Column({
    type: 'enum',
    enum: SkillVote,
    enumName: 'skill_vote_enum',
  })
  skill_vote: SkillVote;

  @Column({
    type: 'enum',
    enum: ConductVote,
    enumName: 'conduct_vote_enum',
  })
  conduct_vote: ConductVote;
}
