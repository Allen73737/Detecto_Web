import type { Env } from '../config/env.js';
import type { Logger } from '../config/logger.js';
import type { AiClient } from '../services/aiClient.js';
import type { Auth } from '../services/auth.js';
import type { Orchestrator } from '../services/orchestrator.js';
import type { Store } from '../store/store.js';

export interface Ctx {
  env: Env;
  logger: Logger;
  ai: AiClient;
  store: Store;
  orch: Orchestrator;
  auth: Auth;
}
