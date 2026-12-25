import { describe, expect, it } from 'vitest';
import { parseIdentifier, sameIdentifier } from '../lib/reputation.js';

describe('reputation identifiers', () => {
  it('tells UPI IDs, e-mails and phone numbers apart', () => {
    expect(parseIdentifier('Winner@OkAxis')).toEqual({ type: 'upi', value: 'winner@okaxis' });
    expect(parseIdentifier('help@sbi.co.in')).toEqual({ type: 'email', value: 'help@sbi.co.in' });
    expect(parseIdentifier('+91 98765-43210')).toEqual({ type: 'phone', value: '9876543210' });
    expect(parseIdentifier('not an id')).toBeNull();
    expect(parseIdentifier('12345')).toBeNull();
  });

  it('compares phone numbers by their last ten digits only', () => {
    expect(sameIdentifier('phone', '+91 9876543210', '09876543210')).toBe(true);
    expect(sameIdentifier('phone', '9876543210', '9876543211')).toBe(false);
    expect(sameIdentifier('upi', 'A@okaxis', 'a@okaxis')).toBe(true);
  });
});
