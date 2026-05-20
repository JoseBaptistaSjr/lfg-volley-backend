import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { MatchesService } from './matches.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { IAuthUser } from '../../common/types/auth-user.interface';
import { CreateMatchDto } from './dto/create-match.dto';
import { UpdateMatchDto } from './dto/update-match.dto';
import { ListMatchesQueryDto } from './dto/list-matches-query.dto';
import { PaginationQueryDto } from './dto/pagination-query.dto';
import { MatchResponseDto } from './dto/match-response.dto';

@Controller('matches')
export class MatchesController {
  constructor(private readonly matchesService: MatchesService) {}

  @Post()
  async create(
    @CurrentUser() user: IAuthUser,
    @Body() dto: CreateMatchDto,
  ): Promise<MatchResponseDto> {
    return this.matchesService.create(user.id, dto);
  }

  @Get()
  async findNearby(@Query() query: ListMatchesQueryDto): Promise<{
    data: MatchResponseDto[];
    meta: { page: number; limit: number; total: number };
  }> {
    return this.matchesService.findNearby(query);
  }

  // GET /matches/organized — DEVE vir antes de GET :id (rota estática antes de dinâmica)
  @Get('organized')
  async findOrganized(
    @Query() query: PaginationQueryDto,
    @CurrentUser() user: IAuthUser,
  ): Promise<{
    data: MatchResponseDto[];
    meta: { page: number; limit: number; total: number };
  }> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    return this.matchesService.findOrganized(user.id, page, limit);
  }

  // GET /matches/participating — DEVE vir antes de GET :id (rota estática antes de dinâmica)
  @Get('participating')
  async findParticipating(
    @Query() query: PaginationQueryDto,
    @CurrentUser() user: IAuthUser,
  ): Promise<{
    data: MatchResponseDto[];
    meta: { page: number; limit: number; total: number };
  }> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    return this.matchesService.findParticipating(user.id, page, limit);
  }

  @Get(':id')
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: IAuthUser,
  ): Promise<MatchResponseDto> {
    return this.matchesService.findOne(id, user.id);
  }

  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: IAuthUser,
    @Body() dto: UpdateMatchDto,
  ): Promise<MatchResponseDto> {
    return this.matchesService.update(id, user.id, dto);
  }

  // DELETE semântico de negócio — NÃO remove o registro do banco.
  // Muda status da partida para CANCELLED.
  @Delete(':id')
  async cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: IAuthUser,
  ): Promise<MatchResponseDto> {
    return this.matchesService.cancel(id, user.id);
  }
}
