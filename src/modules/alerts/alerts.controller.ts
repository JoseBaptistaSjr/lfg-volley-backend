import { ApiTags } from '@nestjs/swagger';
import { ApiEndpoint } from '../../common/decorators/api-endpoint.decorator';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { AlertsService } from './alerts.service';
import type { IAuthUser } from '../../common/types/auth-user.interface';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { CreateAlertDto } from './dto/create-alert.dto';
import { UpdateAlertDto } from './dto/update-alert.dto';
import { AlertResponseDto } from './dto/alert-response.dto';

@ApiTags('Alertas')
@Controller('alerts')
export class AlertsController {
  constructor(private readonly alertsService: AlertsService) {}

  @ApiEndpoint({
    summary: 'Cria um alerta "Me Avise"',
    description:
      'Recebe push quando uma partida for criada dentro do raio. Limite de 5 alertas por usuário.',
    type: AlertResponseDto,
    status: 201,
  })
  @Post()
  async create(
    @CurrentUser() user: IAuthUser,
    @Body() dto: CreateAlertDto,
  ): Promise<AlertResponseDto> {
    return this.alertsService.create(user.id, dto);
  }

  @ApiEndpoint({
    summary: 'Lista os alertas do usuário',
    type: AlertResponseDto,
    isArray: true,
  })
  @Get()
  async findByUser(
    @CurrentUser() user: IAuthUser,
  ): Promise<AlertResponseDto[]> {
    return this.alertsService.findByUser(user.id);
  }

  @ApiEndpoint({
    summary: 'Atualiza um alerta',
    description: 'Envie active: false para desativar.',
    type: AlertResponseDto,
  })
  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: IAuthUser,
    @Body() dto: UpdateAlertDto,
  ): Promise<AlertResponseDto> {
    return this.alertsService.update(id, user.id, dto);
  }

  // Hard delete — retorna 204 No Content
  @ApiEndpoint({ summary: 'Remove um alerta', status: 204 })
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: IAuthUser,
  ): Promise<void> {
    return this.alertsService.delete(id, user.id);
  }
}
