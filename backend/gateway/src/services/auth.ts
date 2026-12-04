import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { RequestHandler } from 'express';
import type { Env } from '../config/env.js';
import type { Logger } from '../config/logger.js';
import { AppError } from '../middleware/errorHandler.js';
import { newId, nowIso, randomToken, sha256 } from '../lib/util.js';
import type { Store } from '../store/store.js';
import type { ApiKeyDoc, Role, Scope, UserDoc } from '../types/domain.js';
import { metrics } from './metrics.js';

const ROLE_RANK: Record<Role, number> = { user: 0, analyst: 1, admin: 2 };

export interface AuthUser {
  id: string;
  email: string;
  role: Role;
  orgId?: string | null;
}

declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthUser;
    apiKey?: ApiKeyDoc;
    sessionHash?: string | null;
  }
}

export function createAuth(env: Env, store: Store, logger: Logger) {
  const secret = env.JWT_SECRET || randomToken(48); // dev: ephemeral secret per process
  if (!env.JWT_SECRET) logger.warn('JWT_SECRET not set; using an ephemeral secret (dev only)');

  async function register(email: string, password: string, role: Role = 'user'): Promise<UserDoc> {
    const normalized = email.trim().toLowerCase();
    if (await store.users.find({ email: normalized }, { limit: 1 }).then((r) => r.length))
      throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists.');
    const user: UserDoc = {
      id: newId(),
      createdAt: nowIso(),
      email: normalized,
      passwordHash: await bcrypt.hash(password, env.BCRYPT_ROUNDS),
      role,
      disabled: false,
      lastLoginAt: null,
    };
    await store.users.insert(user);
    return user;
  }

  async function login(
    email: string,
    password: string,
  ): Promise<{ token: string; user: AuthUser }> {
    const [user] = await store.users.find({ email: email.trim().toLowerCase() }, { limit: 1 });
    const ok = user && !user.disabled && (await bcrypt.compare(password, user.passwordHash));
    if (!ok || !user) {
      metrics.inc('login_failed');
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
    }
    await store.users.update(user.id, { lastLoginAt: nowIso() });
    const auth: AuthUser = { id: user.id, email: user.email, role: user.role };
    const token = jwt.sign(auth, secret, {
      expiresIn: env.JWT_TTL as jwt.SignOptions['expiresIn'],
      algorithm: 'HS256',
    });
    return { token, user: auth };
  }

  async function bootstrapAdmin() {
    if (!env.ADMIN_EMAIL || !env.ADMIN_PASSWORD) return;
    const existing = await store.users.find({ email: env.ADMIN_EMAIL.toLowerCase() }, { limit: 1 });
    if (!existing.length) {
      await register(env.ADMIN_EMAIL, env.ADMIN_PASSWORD, 'admin');
      logger.info('bootstrap admin account created');
    }
  }

  /** Attaches req.user when a valid bearer token is present (does not require one). */
  const optionalUser: RequestHandler = async (req, _res, next) => {
    const header = req.header('authorization');
    if (header?.startsWith('Bearer ')) {
      try {
        const payload = jwt.verify(header.slice(7), secret, { algorithms: ['HS256'] }) as AuthUser;
        const user = await store.users.get(payload.id);
        if (user && !user.disabled)
          req.user = {
            id: user.id,
            email: user.email,
            role: user.role,
            orgId: user.orgId ?? null,
          };
      } catch {
        /* invalid token => anonymous */
      }
    }
    next();
  };

  const requireRole =
    (role: Role): RequestHandler =>
    (req, _res, next) => {
      if (!req.user) return next(new AppError(401, 'UNAUTHORIZED', 'Sign in required.'));
      if (ROLE_RANK[req.user.role] < ROLE_RANK[role])
        return next(new AppError(403, 'FORBIDDEN', 'You do not have permission for this action.'));
      next();
    };

  // ------------------------------------------------------------------ API keys
  async function createApiKey(
    ownerUserId: string,
    name: string,
    scopes: Scope[],
    rateLimitPerMin: number,
    kind: 'api' | 'extension' = 'api',
  ): Promise<{ key: string; doc: ApiKeyDoc }> {
    const key = `dk_${kind === 'api' ? 'live' : 'ext'}_${randomToken(24)}`;
    const doc: ApiKeyDoc = {
      id: newId(),
      createdAt: nowIso(),
      name,
      prefix: key.slice(0, 12),
      hash: sha256(key),
      ownerUserId,
      scopes,
      rateLimitPerMin,
      revoked: false,
      lastUsedAt: null,
      webhookUrl: null,
      webhookSecret: null,
      kind,
    };
    await store.apiKeys.insert(doc);
    return { key, doc };
  }

  /** Requires a valid, unrevoked API key (X-API-Key) carrying the given scope. */
  const requireApiKey =
    (scope: Scope): RequestHandler =>
    async (req, _res, next) => {
      try {
        const raw = req.header('x-api-key');
        if (!raw) throw new AppError(401, 'API_KEY_REQUIRED', 'Send your API key in X-API-Key.');
        const [doc] = await store.apiKeys.find({ hash: sha256(raw) }, { limit: 1 });
        if (!doc || doc.revoked)
          throw new AppError(401, 'INVALID_API_KEY', 'API key is invalid or revoked.');
        if (!doc.scopes.includes(scope))
          throw new AppError(403, 'INSUFFICIENT_SCOPE', `This key lacks the '${scope}' scope.`);
        req.apiKey = doc;
        void store.apiKeys.update(doc.id, { lastUsedAt: nowIso() });
        next();
      } catch (e) {
        next(e);
      }
    };

  return {
    register,
    login,
    bootstrapAdmin,
    optionalUser,
    requireRole,
    createApiKey,
    requireApiKey,
  };
}

export type Auth = ReturnType<typeof createAuth>;

/** Anonymous sessions: the browser keeps a random token; only its hash is stored server-side. */
export const sessionMiddleware: RequestHandler = (req, _res, next) => {
  const token = req.header('x-detecto-session');
  req.sessionHash = token && /^[A-Za-z0-9_-]{24,128}$/.test(token) ? sha256(token) : null;
  next();
};
