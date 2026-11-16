import { randomUUID } from 'crypto';
import type { IncomingMessage, ServerResponse } from 'http';
import type { Params } from 'nestjs-pino';

const REQUEST_ID_HEADER = 'x-request-id';
const MAX_REQUEST_ID_LENGTH = 64;

// Reaproveita o id vindo do proxy (com limite, é entrada externa) ou gera um.
// Devolvido no header da resposta para correlacionar suporte e logs.
export function resolveRequestId(
  req: IncomingMessage,
  res: ServerResponse,
): string {
  const incoming = req.headers[REQUEST_ID_HEADER];
  const id =
    typeof incoming === 'string' &&
    incoming.length > 0 &&
    incoming.length <= MAX_REQUEST_ID_LENGTH
      ? incoming
      : randomUUID();

  res.setHeader(REQUEST_ID_HEADER, id);
  return id;
}

// A query string fica fora dos logs: a busca envia a localização do usuário.
export const pathOnly = (url = '') => url.split('?')[0];

export function logLevelFor(
  status: number,
  error?: Error,
): 'info' | 'warn' | 'error' {
  if (error || status >= 500) return 'error';
  if (status >= 400) return 'warn';
  return 'info';
}

// Logs JSON em uma linha por evento, prontos para busca no Render/Datadog etc.
// LOG_PRETTY=true deixa legível em desenvolvimento (pino-pretty é devDependency,
// por isso não pode ser ligado na imagem de produção).
export function buildLoggerParams(): Params {
  return {
    pinoHttp: {
      level:
        process.env.NODE_ENV === 'test'
          ? 'silent'
          : (process.env.LOG_LEVEL ?? 'info'),
      genReqId: resolveRequestId,
      autoLogging: {
        ignore: (req) => pathOnly(req.url).endsWith('/health'),
      },
      customLogLevel: (_req, res, error) => logLevelFor(res.statusCode, error),
      customProps: (req) => ({
        userId: (req as IncomingMessage & { user?: { id: string } }).user?.id,
      }),
      serializers: {
        req: (req: { id: string; method: string; url: string }) => ({
          id: req.id,
          method: req.method,
          url: pathOnly(req.url),
        }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      },
      redact: ['req.headers.authorization', 'req.headers.cookie'],
      ...(process.env.LOG_PRETTY === 'true' && {
        transport: { target: 'pino-pretty', options: { singleLine: true } },
      }),
    },
  };
}
