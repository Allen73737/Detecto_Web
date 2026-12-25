import express, { type Express } from 'express';
import { pinoHttp } from 'pino-http';
import type { Env } from './config/env.js';
import type { Logger } from './config/logger.js';
import { compressJson } from './middleware/compressJson.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { analyzeLimiter, fairUseLimiter, pollLimiter } from './middleware/rateLimit.js';
import { requestId } from './middleware/requestId.js';
import { securityHeaders, strictCors } from './middleware/security.js';
import { accountRouter } from './routes/account.js';
import { adminRouter } from './routes/admin.js';
import { casesRouter } from './routes/cases.js';
import type { Ctx } from './routes/context.js';
import { developerApiRouter } from './routes/developerApi.js';
import { healthRouter } from './routes/health.js';
import { intelRouter } from './routes/intel.js';
import { buildOpenApi } from './routes/openapi.js';
import { safetyRouter } from './routes/safety.js';
import { studyRouter } from './routes/study.js';
import { scanRouter } from './routes/scan.js';
import type { AiClient } from './services/aiClient.js';
import { createAuth, sessionMiddleware, type Auth } from './services/auth.js';
import { createOrchestrator, type Orchestrator } from './services/orchestrator.js';
import type { Store } from './store/store.js';

export interface AppDeps {
  env: Env;
  logger: Logger;
  ai: AiClient;
  store: Store;
  auth?: Auth;
  orch?: Orchestrator;
}

export function createApp(deps: AppDeps): Express & { ctx: Ctx } {
  const { env, logger, ai, store } = deps;
  const auth = deps.auth ?? createAuth(env, store, logger);
  const orch = deps.orch ?? createOrchestrator({ env, logger, ai, store });
  const ctx: Ctx = { env, logger, ai, store, orch, auth };

  const app = express() as Express & { ctx: Ctx };
  app.ctx = ctx;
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
  app.use(compressJson());
  app.use(strictCors(env.corsOrigins));
  app.use(express.json({ limit: '200kb' }));
  app.use(sessionMiddleware);
  app.use(auth.optionalUser);

  // Health is not rate limited so uptime probes and the UI indicator keep working.
  app.use(healthRouter(ai, store));

  app.use('/api', fairUseLimiter(env.RATE_LIMIT_WINDOW_MS, env.RATE_LIMIT_MAX));
  app.use('/api', pollLimiter(env.RATE_LIMIT_WINDOW_MS));
  app.get('/api/v1/openapi.json', (req, res) =>
    res.json(buildOpenApi(`${req.protocol}://${req.get('host')}`)),
  );
  app.use(
    '/api/v1',
    scanRouter(ctx, analyzeLimiter(env.RATE_LIMIT_WINDOW_MS, env.ANALYZE_RATE_LIMIT_MAX)),
  );
  app.use('/api/v1', casesRouter(ctx));
  app.use('/api/v1', intelRouter(ctx));
  app.use('/api/v1', accountRouter(ctx));
  app.use('/api/v1/admin', adminRouter(ctx));
  app.use('/api/v1', developerApiRouter(ctx));
  app.use('/api/v1', safetyRouter(ctx));
  app.use('/api/v1', studyRouter(ctx));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
