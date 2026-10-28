import { ApiTags } from '@nestjs/swagger';
import { ApiEndpoint } from '../../common/decorators/api-endpoint.decorator';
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

@ApiTags('Partidas')
@Controller('matches')
export class MatchesController {
  constructor(private readonly matchesService: MatchesService) {}

  @ApiEndpoint({
    summary: 'Cria uma partida',
    description:
      'O usuário autenticado vira organizador. Dispara push para alertas na área.',
    type: MatchResponseDto,
    status: 201,
  })
  @Post()
  async create(
    @CurrentUser() user: IAuthUser,
    @Body() dto: CreateMatchDto,
  ): Promise<MatchResponseDto> {
    return this.matchesService.create(user.id, dto);
  }

  @ApiEndpoint({
    summary: 'Busca partidas próximas',
    description:
      'Busca por raio com PostGIS (ST_DWithin). Sem filtro de status, retorna partidas futuras OPEN e CONFIRMED.',
    type: MatchResponseDto,
    paginated: true,
  })
  @Get()
  async findNearby(@Query() query: ListMatchesQueryDto): Promise<{
    data: MatchResponseDto[];
    meta: { page: number; limit: number; total: number };
  }> {
    return this.matchesService.findNearby(query);
  }

  // GET /matches/organized — DEVE vir antes de GET :id (rota estática antes de dinâmica)
  @ApiEndpoint({
    summary: 'Partidas organizadas pelo usuário',
    type: MatchResponseDto,
    paginated: true,
  })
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
  @ApiEndpoint({
    summary: 'Partidas em que o usuário está inscrito',
    description: 'Inclui CONFIRMED e WAITLIST.',
    type: MatchResponseDto,
    paginated: true,
  })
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

  @ApiEndpoint({
    summary: 'Detalhes de uma partida',
    description:
      'pix_key e whatsapp_group_url só são preenchidos para o organizador e jogadores confirmados.',
    type: MatchResponseDto,
  })
  @Get(':id')
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: IAuthUser,
  ): Promise<MatchResponseDto> {
    return this.matchesService.findOne(id, user.id);
  }

  @ApiEndpoint({
    summary: 'Atualiza uma partida',
    description: 'Apenas o organizador, e apenas com status OPEN.',
    type: MatchResponseDto,
  })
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
  @ApiEndpoint({
    summary: 'Cancela uma partida',
    description:
      'Muda o status para CANCELLED e notifica os inscritos. O registro não é apagado.',
    type: MatchResponseDto,
  })
  @Delete(':id')
  async cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: IAuthUser,
  ): Promise<MatchResponseDto> {
    return this.matchesService.cancel(id, user.id);
  }
}
