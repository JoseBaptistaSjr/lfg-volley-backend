import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Rating } from '../../database/entities/rating.entity';
import { Match } from '../../database/entities/match.entity';
import { MatchPlayer } from '../../database/entities/match-player.entity';
import { RatingsService } from './ratings.service';
import { RatingsController } from './ratings.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Rating, Match, MatchPlayer])],
  controllers: [RatingsController],
  providers: [RatingsService],
})
export class RatingsModule {}
