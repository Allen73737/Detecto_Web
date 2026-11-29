import 'dotenv/config';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import { createLogger } from './config/logger.js';
import { createAiClient } from './services/aiClient.js';
import { scheduleCleanup } from './services/cleanup.js';
import { createMemoryStore } from './store/memoryStore.js';
import { createMongoStore } from './store/mongoStore.js';

const env = loadEnv();
if (!env.UPLOAD_DIR) env.UPLOAD_DIR = join(tmpdir(), 'detecto-uploads');
const logger = createLogger(env.LOG_LEVEL);

async function main() {
  const store = env.MONGODB_URI
    ? await createMongoStore(env.MONGODB_URI, logger)
    : createMemoryStore();
  if (store.kind === 'memory')
    logger.warn('MONGODB_URI not set: using in-memory store (data is lost on restart)');
  const ai = createAiClient(env.AI_SERVICE_URL, env.AI_SERVICE_TIMEOUT_MS, env.INTERNAL_TOKEN);
  const app = createApp({ env, logger, ai, store });
  await app.ctx.auth.bootstrapAdmin();
  scheduleCleanup(store, env.UPLOAD_DIR, logger);

  const server = app.listen(env.PORT, () => {
    logger.info(
      { port: env.PORT, aiServiceUrl: env.AI_SERVICE_URL, store: store.kind },
      'gateway listening',
    );
  });

  const shutdown = (signal: string) => {
    logger.info({ signal }, 'shutting down');
    server.close(() => {
      void store.close().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err: unknown) => {
  logger.fatal({ errName: (err as Error).name, msg: (err as Error).message }, 'startup failed');
  process.exit(1);
});
