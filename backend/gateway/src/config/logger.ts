import pino from 'pino';

// Submitted content (bodies, query strings, uploaded files) must never be logged.
export function createLogger(level: string) {
  return pino({
    level,
    base: { service: 'gateway' },
    redact: {
      paths: ['req.headers.authorization', 'req.headers.cookie', 'req.headers["x-api-key"]'],
      remove: true,
    },
  });
}

export type Logger = ReturnType<typeof createLogger>;
