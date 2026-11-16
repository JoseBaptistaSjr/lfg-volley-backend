import { ApiTags } from '@nestjs/swagger';
import { ApiEndpoint } from '../../common/decorators/api-endpoint.decorator';
import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
} from '@nestjs/common';
import { UsersService } from './users.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { IAuthUser } from '../../common/types/auth-user.interface';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserResponseDto } from './dto/user-response.dto';
import { PlayerStatsResponseDto } from './dto/player-stats-response.dto';

@ApiTags('Usuários')
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  // Retorna os dados do usuário autenticado.
  // Chama findOrCreate para garantir upsert no primeiro acesso pós-login.
  @ApiEndpoint({
    summary: 'Perfil do usuário autenticado',
    description: 'Cria o registro no primeiro acesso após o login.',
    type: UserResponseDto,
  })
  @Get('me')
  async getMe(@CurrentUser() user: IAuthUser): Promise<UserResponseDto> {
    return this.usersService.findOrCreate(user);
  }

  // Atualiza campos do perfil do usuário autenticado.
  // Apenas os campos enviados no body são atualizados.
  @ApiEndpoint({ summary: 'Atualiza o perfil', type: UserResponseDto })
  @Patch('me')
  async updateMe(
    @CurrentUser() user: IAuthUser,
    @Body() dto: UpdateUserDto,
  ): Promise<UserResponseDto> {
    return this.usersService.updateMe(user.id, dto);
  }

  // ATENÇÃO: este endpoint deve ser declarado APÓS @Get('me') e @Patch('me').
  // NestJS resolve rotas por ordem de declaração — rota estática ('me') deve
  // vir antes da rota dinâmica (':userId') para evitar conflito de matching.
  @ApiEndpoint({
    summary: 'Estatísticas públicas de um jogador',
    description:
      'Partidas jogadas, votos de skill e conduta e badge de cancelamento.',
    type: PlayerStatsResponseDto,
  })
  @Get(':userId/stats')
  async getPlayerStats(
    @Param('userId', ParseUUIDPipe) userId: string,
  ): Promise<PlayerStatsResponseDto> {
    return this.usersService.getPlayerStats(userId);
  }
}
