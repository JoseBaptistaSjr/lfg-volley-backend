import {
  CanActivate,
  ExecutionContext,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { verify, JwtPayload } from 'jsonwebtoken';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { IAuthUser } from '../types/auth-user.interface';

// Payload esperado do JWT emitido pelo Supabase Auth.
interface SupabaseJwtPayload extends JwtPayload {
  sub: string;
  email: string;
  user_metadata?: {
    full_name?: string;
    name?: string;
    avatar_url?: string;
  };
}

interface AuthenticatedRequest {
  headers: { authorization?: string };
  user: IAuthUser;
}

// Guard global de autenticação. Valida o JWT do Supabase localmente
// usando SUPABASE_JWT_SECRET (sem chamada à rede).
// Rotas marcadas com @Public() são dispensadas da validação.
@Injectable()
export class SupabaseAuthGuard implements CanActivate {
  private readonly logger = new Logger(SupabaseAuthGuard.name);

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
    const token = this.extractTokenFromHeader(request);

    if (!token) {
      throw new UnauthorizedException('Token de autenticação não fornecido');
    }

    const secret = process.env.SUPABASE_JWT_SECRET;
    if (!secret) {
      this.logger.error('SUPABASE_JWT_SECRET não configurado');
      throw new UnauthorizedException('Configuração de autenticação inválida');
    }

    try {
      const payload = verify(token, secret, {
        algorithms: ['HS256'],
      }) as SupabaseJwtPayload;

      const name =
        payload.user_metadata?.full_name ??
        payload.user_metadata?.name ??
        payload.email;

      request.user = {
        id: payload.sub,
        email: payload.email,
        name,
        avatar_url: payload.user_metadata?.avatar_url ?? null,
      };

      return true;
    } catch (error) {
      this.logger.warn(`Token inválido: ${(error as Error).message}`);
      throw new UnauthorizedException('Token inválido ou expirado');
    }
  }

  private extractTokenFromHeader(request: {
    headers: { authorization?: string };
  }): string | null {
    const [type, token] = request.headers.authorization?.split(' ') ?? [];
    return type === 'Bearer' ? (token ?? null) : null;
  }
}
