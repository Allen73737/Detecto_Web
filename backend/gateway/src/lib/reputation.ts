// Reputation lookup for a UPI ID, phone number or e-mail address, from human-reviewed data only.
export type IdentifierType = 'upi' | 'phone' | 'email';

const UPI_RE = /^[a-z0-9._-]{2,256}@[a-z][a-z0-9]{1,63}$/; // handle has no dot: name@okaxis
const EMAIL_RE = /^[^\s@]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/;

/** Classify and normalise what a user typed; null when it is none of the three. */
export function parseIdentifier(raw: string): { type: IdentifierType; value: string } | null {
  const v = raw.trim().toLowerCase();
  if (UPI_RE.test(v)) return { type: 'upi', value: v };
  if (EMAIL_RE.test(v)) return { type: 'email', value: v };
  const digits = v.replace(/[\s()+.-]/g, '');
  if (/^\d{10,13}$/.test(digits)) return { type: 'phone', value: digits.slice(-10) };
  return null;
}

/** The same value written differently (+91 98765 43210 vs 9876543210) compares equal. */
export function sameIdentifier(type: IdentifierType, a: string, b: string): boolean {
  if (type !== 'phone') return a.trim().toLowerCase() === b.trim().toLowerCase();
  return a.replace(/\D/g, '').slice(-10) === b.replace(/\D/g, '').slice(-10);
}
