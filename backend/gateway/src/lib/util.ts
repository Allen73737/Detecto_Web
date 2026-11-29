import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { NextFunction, Request, RequestHandler, Response } from 'express';

export const newId = () => randomUUID();
export const nowIso = () => new Date().toISOString();
export const addHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url');

/** Express 4 does not forward async errors; wrap every async handler. */
export function ah(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    fn(req, res, next).catch(next);
  };
}

const EMAIL = /\b([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/g;
const PHONE = /(?<![\w/.@])\+?\(?\d[\d ()-]{8,17}(\d{2})(?![\w/@])/g;
const LONG_DIGITS = /\b\d{12,19}\b/g;

/** Light redaction for free-text fields stored by the gateway (feedback comments, notes). */
export function redactText(s: string): string {
  return s
    .replace(EMAIL, (_m, first: string, domain: string) => `${first}•••@${domain}`)
    .replace(LONG_DIGITS, (m) => '•'.repeat(m.length - 4) + m.slice(-4))
    .replace(PHONE, (m, last: string) => m.slice(0, -2).replace(/\d/g, '•') + last);
}
