import {
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { MatchPlayersService } from './match-players.service';
// Importa apenas o tipo — sem value import desnecessário no bundle
import type { IAuthUser } from '../../common/types/auth-user.interface';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { MatchPlayerResponseDto } from './dto/match-player-response.dto';

@Controller('matches/:matchId/players')
export class MatchPlayersController {
  constructor(
    private readonly matchPlayersService: MatchPlayersService,
  ) {}

  // Entra na partida. Confirma vaga ou entra na waitlist automaticamente.
  @Post()
  async join(
    @Param('matchId', ParseUUIDPipe) matchId: string,
    @CurrentUser() user: IAuthUser,
  ): Promise<MatchPlayerResponseDto> {
    return this.matchPlayersService.join(matchId, user.id);
  }

  // Sai da partida. Promove primeiro waitlisted se o jogador era CONFIRMED.
  @Delete()
  async leave(
    @Param('matchId', ParseUUIDPipe) matchId: string,
    @CurrentUser() user: IAuthUser,
  ): Promise<MatchPlayerResponseDto> {
    return this.matchPlayersService.leave(matchId, user.id);
  }

  // Lista jogadores confirmados e em waitlist da partida.
  @Get()
  async listPlayers(
    @Param('matchId', ParseUUIDPipe) matchId: string,
  ): Promise<MatchPlayerResponseDto[]> {
    return this.matchPlayersService.listPlayers(matchId);
  }
}
