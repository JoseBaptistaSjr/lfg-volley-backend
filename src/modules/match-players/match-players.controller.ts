import { ApiTags } from '@nestjs/swagger';
import { ApiEndpoint } from '../../common/decorators/api-endpoint.decorator';
import {
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { MatchPlayersService } from './match-players.service';
// Importa apenas o tipo — sem value import desnecessário no bundle
import type { IAuthUser } from '../../common/types/auth-user.interface';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { MatchPlayerResponseDto } from './dto/match-player-response.dto';

@ApiTags('Jogadores da partida')
@Controller('matches/:matchId/players')
export class MatchPlayersController {
  constructor(private readonly matchPlayersService: MatchPlayersService) {}

  // Entra na partida. Confirma vaga ou entra na waitlist automaticamente.
  @ApiEndpoint({
    summary: 'Entra na partida',
    description:
      'Confirma a vaga ou entra na waitlist se lotada. Atingir o mínimo confirma a partida.',
    type: MatchPlayerResponseDto,
    status: 201,
  })
  @Post()
  async join(
    @Param('matchId', ParseUUIDPipe) matchId: string,
    @CurrentUser() user: IAuthUser,
  ): Promise<MatchPlayerResponseDto> {
    return this.matchPlayersService.join(matchId, user.id);
  }

  // Sai da partida. Promove primeiro waitlisted se o jogador era CONFIRMED.
  @ApiEndpoint({
    summary: 'Sai da partida',
    description:
      'Fora do prazo de cancelamento conta um furo (no-show). Promove o primeiro da waitlist.',
    type: MatchPlayerResponseDto,
  })
  @Delete()
  async leave(
    @Param('matchId', ParseUUIDPipe) matchId: string,
    @CurrentUser() user: IAuthUser,
  ): Promise<MatchPlayerResponseDto> {
    return this.matchPlayersService.leave(matchId, user.id);
  }

  // Lista jogadores confirmados e em waitlist da partida.
  @ApiEndpoint({
    summary: 'Lista jogadores da partida',
    description: 'Confirmados primeiro, depois waitlist por posição.',
    type: MatchPlayerResponseDto,
    isArray: true,
  })
  @Get()
  async listPlayers(
    @Param('matchId', ParseUUIDPipe) matchId: string,
  ): Promise<MatchPlayerResponseDto[]> {
    return this.matchPlayersService.listPlayers(matchId);
  }

  // Toggle de pagamento de um jogador (PENDING ↔ PAID). Apenas organizador.
  @ApiEndpoint({
    summary: 'Alterna status de pagamento',
    description: 'Apenas o organizador. PENDING ↔ PAID.',
    type: MatchPlayerResponseDto,
  })
  @Patch(':userId/payment')
  async updatePayment(
    @Param('matchId', ParseUUIDPipe) matchId: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @CurrentUser() organizer: IAuthUser,
  ): Promise<MatchPlayerResponseDto> {
    return this.matchPlayersService.updatePayment(
      matchId,
      userId,
      organizer.id,
    );
  }

  // Remove um jogador da partida. Apenas organizador.
  // NÃO é o mesmo DELETE que leave (sair) — este é remoção pelo organizador.
  @ApiEndpoint({
    summary: 'Remove um jogador',
    description: 'Apenas o organizador. Promove o primeiro da waitlist.',
    type: MatchPlayerResponseDto,
  })
  @Delete(':userId')
  async removePlayer(
    @Param('matchId', ParseUUIDPipe) matchId: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @CurrentUser() organizer: IAuthUser,
  ): Promise<MatchPlayerResponseDto> {
    return this.matchPlayersService.removePlayer(matchId, userId, organizer.id);
  }

  // Promove manualmente um jogador da waitlist para CONFIRMED. Apenas organizador.
  @ApiEndpoint({
    summary: 'Promove jogador da waitlist',
    description: 'Apenas o organizador. Pode exceder max_players.',
    type: MatchPlayerResponseDto,
  })
  @Patch(':userId/promote')
  async promotePlayer(
    @Param('matchId', ParseUUIDPipe) matchId: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @CurrentUser() organizer: IAuthUser,
  ): Promise<MatchPlayerResponseDto> {
    return this.matchPlayersService.promotePlayer(
      matchId,
      userId,
      organizer.id,
    );
  }
}
