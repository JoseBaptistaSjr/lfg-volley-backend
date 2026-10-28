import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { SupabaseAuthGuard } from './supabase-auth.guard';
import { IAuthUser } from '../types/auth-user.interface';

type Req = { headers: { authorization?: string }; user?: IAuthUser };

describe('SupabaseAuthGuard', () => {
  const getUser = jest.fn();
  const reflector = { getAllAndOverride: jest.fn() };
  const configService = {
    getOrThrow: jest.fn(() => ({ auth: { getUser } })),
  };
  const guard = new SupabaseAuthGuard(
    reflector as unknown as Reflector,
    configService as unknown as ConfigService,
  );

  const contextFor = (req: Req) =>
    ({
      getHandler: jest.fn(),
      getClass: jest.fn(),
      switchToHttp: () => ({ getRequest: () => req }),
    }) as unknown as ExecutionContext;

  beforeEach(() => {
    jest.clearAllMocks();
    reflector.getAllAndOverride.mockReturnValue(false);
  });

  it('libera rotas @Public() sem validar token', async () => {
    reflector.getAllAndOverride.mockReturnValue(true);

    await expect(guard.canActivate(contextFor({ headers: {} }))).resolves.toBe(
      true,
    );
    expect(getUser).not.toHaveBeenCalled();
  });

  it.each([
    ['sem header', undefined],
    ['esquema diferente de Bearer', 'Basic abc'],
    ['Bearer sem token', 'Bearer'],
  ])('rejeita requisição %s', async (_label, authorization) => {
    await expect(
      guard.canActivate(contextFor({ headers: { authorization } })),
    ).rejects.toThrow(UnauthorizedException);
    expect(getUser).not.toHaveBeenCalled();
  });

  it('rejeita token que o Supabase não reconhece', async () => {
    getUser.mockResolvedValue({
      data: { user: null },
      error: { message: 'invalid JWT' },
    });

    await expect(
      guard.canActivate(contextFor({ headers: { authorization: 'Bearer x' } })),
    ).rejects.toThrow(UnauthorizedException);
    expect(getUser).toHaveBeenCalledWith('x');
  });

  it('popula request.user com os dados do Supabase', async () => {
    getUser.mockResolvedValue({
      data: {
        user: {
          id: 'uid-1',
          email: 'ana@falta1.dev',
          user_metadata: { full_name: 'Ana', avatar_url: 'https://a/b.png' },
        },
      },
      error: null,
    });
    const req: Req = { headers: { authorization: 'Bearer valid' } };

    await expect(guard.canActivate(contextFor(req))).resolves.toBe(true);
    expect(req.user).toEqual({
      id: 'uid-1',
      email: 'ana@falta1.dev',
      name: 'Ana',
      avatar_url: 'https://a/b.png',
    });
  });

  it('usa o e-mail como nome quando não há metadata', async () => {
    getUser.mockResolvedValue({
      data: {
        user: { id: 'uid-2', email: 'bia@falta1.dev', user_metadata: {} },
      },
      error: null,
    });
    const req: Req = { headers: { authorization: 'Bearer valid' } };

    await guard.canActivate(contextFor(req));

    expect(req.user).toMatchObject({
      name: 'bia@falta1.dev',
      avatar_url: null,
    });
  });
});
