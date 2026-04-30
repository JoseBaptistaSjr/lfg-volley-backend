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

@Controller('matches/:matchId/ratings')
export class RatingsController {
  constructor(private readonly ratingsService: RatingsService) {}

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
  @Get()
  async findByMatch(
    @Param('matchId', ParseUUIDPipe) matchId: string,
    @CurrentUser() user: IAuthUser,
  ): Promise<RatingResponseDto[]> {
    return this.ratingsService.findByMatch(matchId, user.id);
  }
}
