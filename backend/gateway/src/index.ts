import 'dotenv/config';
import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import { createLogger } from './config/logger.js';
import { createAiClient } from './services/aiClient.js';
import { createDatabase } from './services/db.js';

const env = loadEnv();
const logger = createLogger(env.LOG_LEVEL);
const ai = createAiClient(env.AI_SERVICE_URL, env.AI_SERVICE_TIMEOUT_MS);
const db = createDatabase(env.MONGODB_URI, logger);

const server = createApp({ env, logger, ai, db }).listen(env.PORT, () => {
  logger.info({ port: env.PORT, aiServiceUrl: env.AI_SERVICE_URL }, 'gateway listening');
});

function shutdown(signal: string) {
  logger.info({ signal }, 'shutting down');
  server.close(() => {
    void db.disconnect().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
