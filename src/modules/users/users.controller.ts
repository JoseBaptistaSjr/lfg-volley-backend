import { Body, Controller, Get, Patch } from '@nestjs/common';
import { UsersService } from './users.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { IAuthUser } from '../../common/types/auth-user.interface';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserResponseDto } from './dto/user-response.dto';

@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  // Retorna os dados do usuário autenticado.
  // Chama findOrCreate para garantir upsert no primeiro acesso pós-login.
  @Get('me')
  async getMe(@CurrentUser() user: IAuthUser): Promise<UserResponseDto> {
    return this.usersService.findOrCreate(user);
  }

  // Atualiza campos do perfil do usuário autenticado.
  // Apenas os campos enviados no body são atualizados.
  @Patch('me')
  async updateMe(
    @CurrentUser() user: IAuthUser,
    @Body() dto: UpdateUserDto,
  ): Promise<UserResponseDto> {
    return this.usersService.updateMe(user.id, dto);
  }
}
