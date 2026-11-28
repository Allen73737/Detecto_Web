import express, { type Express } from 'express';
import { pinoHttp } from 'pino-http';
import type { Env } from './config/env.js';
import type { Logger } from './config/logger.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { fairUseLimiter } from './middleware/rateLimit.js';
import { requestId } from './middleware/requestId.js';
import { securityHeaders, strictCors } from './middleware/security.js';
import { healthRouter } from './routes/health.js';
import type { AiClient } from './services/aiClient.js';
import type { Database } from './services/db.js';

export interface AppDeps {
  env: Env;
  logger: Logger;
  ai: AiClient;
  db: Database;
}

export function createApp({ env, logger, ai, db }: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(requestId);
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => (req as express.Request).id,
      // Log method, path (no query string), status and timing only: never content.
      serializers: {
        req: (req: { method: string; url: string }) => ({
          method: req.method,
          path: req.url.split('?')[0],
        }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      },
    }),
  );
  app.use(securityHeaders());
  app.use(strictCors(env.corsOrigins));
  app.use(express.json({ limit: '100kb' }));

  // Health is not rate limited so uptime probes and the UI indicator keep working.
  app.use(healthRouter(ai, db));

  app.use('/api', fairUseLimiter(env.RATE_LIMIT_WINDOW_MS, env.RATE_LIMIT_MAX));
  // Phase 1: /api/v1 analyze, scans, reports, history, feedback routes mount here.

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
