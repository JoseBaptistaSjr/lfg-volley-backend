import { Body, Controller, Delete, Param, Post } from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import type { IAuthUser } from '../../common/types/auth-user.interface';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RegisterTokenDto } from './dto/register-token.dto';
import { PushTokenResponseDto } from './dto/push-token-response.dto';

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  // Registra ou atualiza o push token do dispositivo autenticado.
  @Post('token')
  async registerToken(
    @CurrentUser() user: IAuthUser,
    @Body() dto: RegisterTokenDto,
  ): Promise<PushTokenResponseDto> {
    return this.notificationsService.registerToken(user.id, dto);
  }

  // Desativa o token do dispositivo informado pelo usuário autenticado.
  @Delete('token/:deviceId')
  async deactivateToken(
    @CurrentUser() user: IAuthUser,
    @Param('deviceId') deviceId: string,
  ): Promise<void> {
    return this.notificationsService.deactivateToken(user.id, deviceId);
  }
}
