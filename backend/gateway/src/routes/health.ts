import { Router } from 'express';
import type { AiClient } from '../services/aiClient.js';
import type { Store } from '../store/store.js';
import type { GatewayHealthResponse } from '../types/api.js';

export const GATEWAY_VERSION = '1.0.0';

export function healthRouter(ai: AiClient, store: Pick<Store, 'health'>): Router {
  const router = Router();

  router.get('/health', async (req, res) => {
    const aiService = await ai.checkHealth(req.id);
    const database = store.health();
    // "degraded" when a configured dependency is down; "disabled" does not degrade.
    const degraded = aiService.status === 'down' || database.status === 'down';
    const body: GatewayHealthResponse = {
      status: degraded ? 'degraded' : 'ok',
      service: 'gateway',
      version: GATEWAY_VERSION,
      time: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      dependencies: { aiService, database },
    };
    res.setHeader('Cache-Control', 'no-store');
    res.json(body);
  });

  return router;
}
