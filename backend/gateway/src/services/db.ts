import mongoose from 'mongoose';
import type { DependencyHealth } from '../types/api.js';
import type { Logger } from '../config/logger.js';

export interface Database {
  health(): DependencyHealth;
  disconnect(): Promise<void>;
}

/** Connects to MongoDB if a URI is configured. Connection failures are reported, not fatal. */
export function createDatabase(uri: string, logger: Logger): Database {
  if (!uri) {
    return {
      health: () => ({ status: 'disabled', detail: 'MONGODB_URI not set' }),
      disconnect: async () => {},
    };
  }

  mongoose.set('strictQuery', true);
  mongoose
    .connect(uri, { serverSelectionTimeoutMS: 5000 })
    .then(() => logger.info('mongodb connected'))
    .catch((err: unknown) =>
      logger.error(
        { errName: err instanceof Error ? err.name : 'unknown' },
        'mongodb connect failed',
      ),
    );

  return {
    health: () =>
      mongoose.connection.readyState === 1
        ? { status: 'up' }
        : { status: 'down', detail: 'not connected' },
    disconnect: () => mongoose.disconnect(),
  };
}
