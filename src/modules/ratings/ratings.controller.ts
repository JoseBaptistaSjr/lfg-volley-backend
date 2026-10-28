import { ApiTags } from '@nestjs/swagger';
import { ApiEndpoint } from '../../common/decorators/api-endpoint.decorator';
import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { RatingsService } from './ratings.service';
import type { IAuthUser } from '../../common/types/auth-user.interface';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { CreateRatingDto } from './dto/create-rating.dto';
import { RatingResponseDto } from './dto/rating-response.dto';

@ApiTags('Avaliações')
@Controller('matches/:matchId/ratings')
export class RatingsController {
  constructor(private readonly ratingsService: RatingsService) {}

  @ApiEndpoint({
    summary: 'Avalia um jogador',
    description:
      'Skill relativa ao nível declarado + conduta. Só entre confirmados, até 24h após a partida.',
    type: RatingResponseDto,
    status: 201,
  })
  @Post()
  async create(
    @Param('matchId', ParseUUIDPipe) matchId: string,
    @CurrentUser() user: IAuthUser,
    @Body() dto: CreateRatingDto,
  ): Promise<RatingResponseDto> {
    return this.ratingsService.create(matchId, user.id, dto);
  }

  // Retorna apenas avaliações feitas pelo usuário autenticado nesta partida.
  // Avaliações cegas: o que o usuário recebeu NÃO é exposto.
  @ApiEndpoint({
    summary: 'Avaliações que o usuário deu na partida',
    description:
      'Avaliações são cegas: ninguém vê o que recebeu individualmente.',
    type: RatingResponseDto,
    isArray: true,
  })
  @Get()
  async findByMatch(
    @Param('matchId', ParseUUIDPipe) matchId: string,
    @CurrentUser() user: IAuthUser,
  ): Promise<RatingResponseDto[]> {
    return this.ratingsService.findByMatch(matchId, user.id);
  }
}
