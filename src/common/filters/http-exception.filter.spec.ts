import { ArgumentsHost, NotFoundException } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { GlobalExceptionFilter } from './http-exception.filter';

jest.mock('@sentry/nestjs', () => ({ captureException: jest.fn() }));

describe('GlobalExceptionFilter', () => {
  const filter = new GlobalExceptionFilter();
  const json = jest.fn();
  const status = jest.fn(() => ({ json }));
  const host = {
    switchToHttp: () => ({ getResponse: () => ({ status }) }),
  } as unknown as ArgumentsHost;

  beforeEach(() => jest.clearAllMocks());

  it('repassa HttpException com status e corpo originais', () => {
    filter.catch(new NotFoundException('Partida não encontrada'), host);

    expect(status).toHaveBeenCalledWith(404);
    expect(Sentry.captureException).not.toHaveBeenCalled();
    expect(json).toHaveBeenCalledWith({
      statusCode: 404,
      message: 'Partida não encontrada',
      error: 'Not Found',
    });
  });

  it('esconde detalhes de erros inesperados (sem stack trace)', () => {
    jest.spyOn(filter['logger'], 'error').mockImplementation(() => undefined);

    const error = new Error('connection refused at 10.0.0.5:5432');
    filter.catch(error, host);

    expect(Sentry.captureException).toHaveBeenCalledWith(error);

    expect(status).toHaveBeenCalledWith(500);
    expect(json).toHaveBeenCalledWith({
      statusCode: 500,
      message: 'Erro interno do servidor',
      error: 'Internal Server Error',
    });
  });
});
