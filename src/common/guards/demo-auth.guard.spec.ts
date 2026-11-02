import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DemoAuthGuard } from './demo-auth.guard';
import { DEMO_USERS } from '../../database/seeds/demo-users';
import { IAuthUser } from '../types/auth-user.interface';

type Req = { headers: { authorization?: string }; user?: IAuthUser };

describe('DemoAuthGuard', () => {
  const reflector = { getAllAndOverride: jest.fn() };
  const guard = new DemoAuthGuard(reflector as unknown as Reflector);

  const contextFor = (req: Req) =>
    ({
      getHandler: jest.fn(),
      getClass: jest.fn(),
      switchToHttp: () => ({ getRequest: () => req }),
    }) as unknown as ExecutionContext;

  beforeEach(() => reflector.getAllAndOverride.mockReturnValue(false));

  it('aceita um jogador do seed e popula request.user', () => {
    const req: Req = {
      headers: { authorization: `Bearer ${DEMO_USERS[0].id}` },
    };

    expect(guard.canActivate(contextFor(req))).toBe(true);
    expect(req.user).toMatchObject({
      id: DEMO_USERS[0].id,
      name: DEMO_USERS[0].name,
    });
  });

  it.each([
    ['sem header', undefined],
    ['outro esquema', `Basic ${DEMO_USERS[0].id}`],
    ['uuid fora do seed', 'Bearer 7b0b8b4e-0000-4000-8000-000000000000'],
  ])('rejeita requisição %s', (_label, authorization) => {
    expect(() =>
      guard.canActivate(contextFor({ headers: { authorization } })),
    ).toThrow(UnauthorizedException);
  });

  it('libera rotas @Public()', () => {
    reflector.getAllAndOverride.mockReturnValue(true);

    expect(guard.canActivate(contextFor({ headers: {} }))).toBe(true);
  });
});
