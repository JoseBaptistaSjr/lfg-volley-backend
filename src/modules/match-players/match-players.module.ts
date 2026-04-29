import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MatchPlayer } from '../../database/entities/match-player.entity';
import { Match } from '../../database/entities/match.entity';
import { MatchPlayersService } from './match-players.service';
import { MatchPlayersController } from './match-players.controller';

// Match é necessário no forFeature pois o service faz findOne(Match, ...)
// dentro das transações via qr.manager.
@Module({
  imports: [TypeOrmModule.forFeature([MatchPlayer, Match])],
  controllers: [MatchPlayersController],
  providers: [MatchPlayersService],
})
export class MatchPlayersModule {}
