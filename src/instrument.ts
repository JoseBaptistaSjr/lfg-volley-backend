import * as Sentry from '@sentry/nestjs';
import * as dotenv from 'dotenv';

// Importado antes de tudo no main.ts, como o Sentry exige.
// Sem SENTRY_DSN nada é enviado: captureException vira no-op.
dotenv.config();

if (process.env.SENTRY_DSN) {
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.NODE_ENV,
    // Só erros: tracing de performance ficaria caro sem necessidade na v1
    tracesSampleRate: 0,
  });
}
