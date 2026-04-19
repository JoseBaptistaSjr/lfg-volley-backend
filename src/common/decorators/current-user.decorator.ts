import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { IAuthUser } from '../types/auth-user.interface';

// Decorator @CurrentUser() — extrai o usuário autenticado do request.
// Populado pelo SupabaseAuthGuard após validação do JWT.
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): IAuthUser => {
    const request = ctx.switchToHttp().getRequest<{ user: IAuthUser }>();
    return request.user;
  },
);
