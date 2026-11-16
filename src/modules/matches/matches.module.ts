import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Match } from '../../database/entities/match.entity';
import { MatchPlayer } from '../../database/entities/match-player.entity';
import { MatchesService } from './matches.service';
import { MatchesController } from './matches.controller';
import { MatchLifecycleService } from './match-lifecycle.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { AlertsModule } from '../alerts/alerts.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Match, MatchPlayer]),
    NotificationsModule,
    AlertsModule,
  ],
  controllers: [MatchesController],
  providers: [MatchesService, MatchLifecycleService],
})
export class MatchesModule {}
