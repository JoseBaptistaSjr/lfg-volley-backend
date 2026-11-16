import { isDemoAuth } from './auth-mode';

describe('isDemoAuth', () => {
  const original = { ...process.env };

  afterEach(() => {
    process.env = { ...original };
  });

  it('fica desligado por padrão', () => {
    delete process.env.AUTH_MODE;
    expect(isDemoAuth()).toBe(false);
  });

  it('liga com AUTH_MODE=demo fora de produção', () => {
    process.env.AUTH_MODE = 'demo';
    process.env.NODE_ENV = 'development';
    expect(isDemoAuth()).toBe(true);
  });

  it('recusa o modo demo em produção', () => {
    process.env.AUTH_MODE = 'demo';
    process.env.NODE_ENV = 'production';
    expect(() => isDemoAuth()).toThrow(/não é permitido/);
  });
});
