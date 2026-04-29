import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Match } from '../../database/entities/match.entity';
import { MatchPlayer } from '../../database/entities/match-player.entity';
import { MatchesService } from './matches.service';
import { MatchesController } from './matches.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Match, MatchPlayer])],
  controllers: [MatchesController],
  providers: [MatchesService],
  // MatchesService exportado para uso futuro no MatchPlayersModule (Etapa 05)
  exports: [MatchesService],
})
export class MatchesModule {}
