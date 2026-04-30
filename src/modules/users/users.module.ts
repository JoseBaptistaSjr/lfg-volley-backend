import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../../database/entities/user.entity';
import { MatchPlayer } from '../../database/entities/match-player.entity';
import { Rating } from '../../database/entities/rating.entity';
import { UsersService } from './users.service';
import { UsersController } from './users.controller';

// UsersService NÃO é exportado nesta etapa — nenhum módulo externo precisa dele.
@Module({
  imports: [TypeOrmModule.forFeature([User, MatchPlayer, Rating])],
  controllers: [UsersController],
  providers: [UsersService],
})
export class UsersModule {}
