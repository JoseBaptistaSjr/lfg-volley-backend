import {
  CanActivate,
  ExecutionContext,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { SupabaseClient } from '@supabase/supabase-js';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { IAuthUser } from '../types/auth-user.interface';

// Metadados opcionais do usuário retornados pelo Supabase Auth.
interface SupabaseUserMetadata {
  full_name?: string;
  name?: string;
  avatar_url?: string;
}

interface AuthenticatedRequest {
  headers: { authorization?: string };
  user: IAuthUser;
}

// Guard global de autenticação. Valida o token via supabase.auth.getUser(),
// conforme recomendação oficial para JWT Signing Keys assimétricas.
// Rotas marcadas com @Public() são dispensadas da validação.
@Injectable()
export class SupabaseAuthGuard implements CanActivate {
  private readonly logger = new Logger(SupabaseAuthGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly configService: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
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

    // SupabaseClient requer tipo Database gerado pelo CLI — sem geração de tipos,
    // any é inevitável nos generics. Aceitável enquanto não houver schema tipado.
    const supabase = this.configService.getOrThrow<SupabaseClient>('supabase');
    const { data, error } = await supabase.auth.getUser(token);

    if (error || !data.user) {
      this.logger.warn(
        `Token inválido: ${error?.message ?? 'usuário não encontrado'}`,
      );
      throw new UnauthorizedException('Token inválido ou expirado');
    }

    const metadata = data.user.user_metadata as SupabaseUserMetadata;
    const email = data.user.email ?? '';

    request.user = {
      id: data.user.id,
      email,
      name: metadata.full_name ?? metadata.name ?? email,
      avatar_url: metadata.avatar_url ?? null,
    };

    return true;
  }

  private extractTokenFromHeader(request: {
    headers: { authorization?: string };
  }): string | null {
    const [type, token] = request.headers.authorization?.split(' ') ?? [];
    return type === 'Bearer' ? (token ?? null) : null;
  }
}
