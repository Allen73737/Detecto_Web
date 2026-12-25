import { z } from 'zod';

const bool = z
  .enum(['true', 'false', '1', '0', ''])
  .default('false')
  .transform((v) => v === 'true' || v === '1');
const boolOn = z
  .enum(['true', 'false', '1', '0', ''])
  .default('true')
  .transform((v) => v !== 'false' && v !== '0');

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  PUBLIC_APP_URL: z.string().url().default('http://localhost:5173'),
  AI_SERVICE_URL: z.string().url().default('http://localhost:8000'),
  AI_SERVICE_TIMEOUT_MS: z.coerce.number().int().positive().default(3000),
  INTERNAL_TOKEN: z.string().default(''),
  // Empty => in-memory store (development only; data is lost on restart).
  MONGODB_URI: z.string().default(''),
  // Empty => rate limits counted per process. Set (redis://...) to share them between instances.
  REDIS_URL: z.string().default(''),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(120),
  ANALYZE_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(15),
  UPLOAD_DIR: z.string().default(''),
  MAX_FILE_MB: z.coerce.number().positive().default(15),
  MAX_FILES: z.coerce.number().int().positive().default(10),
  MAX_REQUEST_MB: z.coerce.number().positive().default(40),
  MAX_TEXT_CHARS: z.coerce.number().int().positive().default(10_000),
  RETENTION_HOURS: z.coerce.number().positive().default(24),
  CASE_RETENTION_DAYS: z.coerce.number().positive().default(30),
  SCAN_TIMEOUT_MS: z.coerce.number().int().positive().default(240_000),
  JWT_SECRET: z.string().default(''),
  JWT_TTL: z.string().default('8h'),
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),
  ADMIN_EMAIL: z.string().default(''),
  ADMIN_PASSWORD: z.string().default(''),
  ALLOW_REGISTRATION: bool,
  WEBHOOKS_ENABLED: bool,
  // Free, keyless k-anonymity API; only a 5-character hash prefix is ever sent.
  PWNED_PASSWORDS_ENABLED: boolOn,
  PWNED_PASSWORDS_URL: z.string().url().default('https://api.pwnedpasswords.com'),
});

export type Env = z.infer<typeof EnvSchema> & { corsOrigins: string[] };

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = EnvSchema.safeParse(source);
  if (!parsed.success) {
    // Report variable names only, never values (they may be secrets).
    const fields = parsed.error.issues.map((i) => i.path.join('.')).join(', ');
    throw new Error(`Invalid environment configuration: ${fields}`);
  }
  const corsOrigins = parsed.data.CORS_ORIGINS.split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  if (parsed.data.NODE_ENV === 'production') {
    const missing = ['INTERNAL_TOKEN', 'JWT_SECRET', 'MONGODB_URI'].filter(
      (k) => !parsed.data[k as keyof typeof parsed.data],
    );
    if (missing.length) throw new Error(`Missing required production settings: ${missing}`);
  }
  return { ...parsed.data, corsOrigins };
}
