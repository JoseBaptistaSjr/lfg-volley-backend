import { IsEnum, IsUUID } from 'class-validator';
import {
  SkillVote,
  ConductVote,
} from '../../../common/types/enums/rating.enums';

export class CreateRatingDto {
  @IsUUID()
  rated_id: string;

  @IsEnum(SkillVote)
  skill_vote: SkillVote;

  @IsEnum(ConductVote)
  conduct_vote: ConductVote;
}
