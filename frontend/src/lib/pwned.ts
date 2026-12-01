// Breached-password check using k-anonymity: the password is hashed (SHA-1) in the browser and
// only the first 5 hex characters of the hash are sent (to the gateway, which asks Have I Been
// Pwned). The match against the returned suffixes happens here, locally.
import { api } from './api';

export async function sha1Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

/** Number of times the password appears in known breaches (0 = not found in that list). */
export async function pwnedCount(
  password: string,
  range: (prefix: string) => Promise<{ entries: [string, number][] }> = api.pwnedRange,
): Promise<number> {
  const hash = await sha1Hex(password);
  const { entries } = await range(hash.slice(0, 5));
  const suffix = hash.slice(5);
  return entries.find(([s]) => s === suffix)?.[1] ?? 0;
}
