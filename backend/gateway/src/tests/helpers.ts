import { createApp } from '../app.js';
import { loadEnv } from '../config/env.js';
import { createLogger } from '../config/logger.js';
import type { AiClient } from '../services/aiClient.js';
import type { Database } from '../services/db.js';
import type { DependencyHealth } from '../types/api.js';

export function buildTestApp(
  opts: {
    ai?: DependencyHealth;
    db?: DependencyHealth;
    env?: NodeJS.ProcessEnv;
  } = {},
) {
  const env = loadEnv({ NODE_ENV: 'test', LOG_LEVEL: 'silent', ...opts.env });
  const ai: AiClient = { checkHealth: async () => opts.ai ?? { status: 'up', latencyMs: 1 } };
  const db: Database = {
    health: () => opts.db ?? { status: 'disabled' },
    disconnect: async () => {},
  };
  return createApp({ env, logger: createLogger('silent'), ai, db });
}
