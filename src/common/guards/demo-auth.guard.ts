import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { IAuthUser } from '../types/auth-user.interface';
import { DEMO_USERS } from '../../database/seeds/demo-users';

interface AuthenticatedRequest {
  headers: { authorization?: string };
  user: IAuthUser;
}

// Guard usado em AUTH_MODE=demo no lugar do SupabaseAuthGuard.
// O token é o id de um jogador do seed ("Bearer <uuid>"); qualquer outro valor
// é rejeitado. A seleção entre os guards fica no AppModule (ver isDemoAuth).
@Injectable()
export class DemoAuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const [type, token] = request.headers.authorization?.split(' ') ?? [];
    const user = DEMO_USERS.find((u) => u.id === token);

    if (type !== 'Bearer' || !user) {
      throw new UnauthorizedException('Usuário de demonstração inválido');
    }

    request.user = {
      id: user.id,
      email: user.email,
      name: user.name,
      avatar_url: user.avatar_url,
    };

    return true;
  }
}
