import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Alert } from '../../database/entities/alert.entity';
import { NotificationsModule } from '../notifications/notifications.module';
import { AlertsService } from './alerts.service';
import { AlertsController } from './alerts.controller';

// AlertsService é exportado para injeção no MatchesModule.
// NotificationsModule é importado para sendPush no triggerForMatch.
@Module({
  imports: [TypeOrmModule.forFeature([Alert]), NotificationsModule],
  controllers: [AlertsController],
  providers: [AlertsService],
  exports: [AlertsService],
})
export class AlertsModule {}
