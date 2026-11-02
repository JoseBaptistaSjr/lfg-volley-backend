import type { IncomingMessage, ServerResponse } from 'http';
import { logLevelFor, pathOnly, resolveRequestId } from './logger.config';

describe('logger.config', () => {
  describe('resolveRequestId', () => {
    const run = (header?: string) => {
      const setHeader = jest.fn();
      const id = resolveRequestId(
        { headers: { 'x-request-id': header } } as unknown as IncomingMessage,
        { setHeader } as unknown as ServerResponse,
      );
      return { id, setHeader };
    };

    it('reaproveita o id recebido do proxy e o devolve na resposta', () => {
      const { id, setHeader } = run('abc-123');

      expect(id).toBe('abc-123');
      expect(setHeader).toHaveBeenCalledWith('x-request-id', 'abc-123');
    });

    it('gera um id quando não há header', () => {
      expect(run().id).toMatch(/^[0-9a-f-]{36}$/);
    });

    it('ignora valores longos demais vindos de fora', () => {
      expect(run('x'.repeat(65)).id).toHaveLength(36);
    });
  });

  it('remove a query string, que pode conter a localização do usuário', () => {
    expect(pathOnly('/api/v1/matches?latitude=-23.5&longitude=-46.6')).toBe(
      '/api/v1/matches',
    );
  });

  it.each([
    [200, undefined, 'info'],
    [404, undefined, 'warn'],
    [500, undefined, 'error'],
    [200, new Error('falha'), 'error'],
  ])('status %d com erro %s loga em %s', (status, error, level) => {
    expect(logLevelFor(status, error)).toBe(level);
  });
});
