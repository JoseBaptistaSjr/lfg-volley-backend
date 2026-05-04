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

@Controller('alerts')
export class AlertsController {
  constructor(private readonly alertsService: AlertsService) {}

  @Post()
  async create(
    @CurrentUser() user: IAuthUser,
    @Body() dto: CreateAlertDto,
  ): Promise<AlertResponseDto> {
    return this.alertsService.create(user.id, dto);
  }

  @Get()
  async findByUser(
    @CurrentUser() user: IAuthUser,
  ): Promise<AlertResponseDto[]> {
    return this.alertsService.findByUser(user.id);
  }

  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: IAuthUser,
    @Body() dto: UpdateAlertDto,
  ): Promise<AlertResponseDto> {
    return this.alertsService.update(id, user.id, dto);
  }

  // Hard delete — retorna 204 No Content
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: IAuthUser,
  ): Promise<void> {
    return this.alertsService.delete(id, user.id);
  }
}
