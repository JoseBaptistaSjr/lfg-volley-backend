import { Controller, Get } from '@nestjs/common';
import { AuthService } from './auth.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { IAuthUser } from '../../common/types/auth-user.interface';
import { AuthResponseDto } from './dto/auth-response.dto';

// Rota temporária — GET /auth/me será movida para GET /users/me na Etapa 03.
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  // Retorna dados do usuário autenticado.
  // O SupabaseAuthGuard já validou o token e populou @CurrentUser().
  // Garante upsert do usuário no banco no primeiro acesso.
  @Get('me')
  async getMe(@CurrentUser() user: IAuthUser): Promise<AuthResponseDto> {
    return this.authService.validateAndUpsertUser(user);
  }
}
