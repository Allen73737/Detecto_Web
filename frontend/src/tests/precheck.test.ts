import { describe, expect, it } from 'vitest';
import { csvCell } from '@/lib/download';
import { defangText, extractPreview } from '@/lib/precheck';

describe('precheck local threat radar', () => {
  it('returns empty preview for blank text', () => {
    const res = extractPreview('   ');
    expect(res.totalIndicators).toBe(0);
    expect(res.urls).toEqual([]);
  });

  it('extracts flagged URLs, UPI IDs, phones, emails, wallets, and scam cues', () => {
    const sample =
      'URGENT: Pay Rs 1,999 registration fee to scammer@ybl or visit http://bit.ly/free-kyc. ' +
      'Call +91 9876543210 or email hr@example.com. Wallet 0x1234567890abcdef1234567890abcdef12345678. ' +
      'Share OTP immediately.';
    const res = extractPreview(sample);
    expect(res.urls[0]?.flags).toEqual(expect.arrayContaining(['http', 'shortener']));
    expect(res.upiIds).toEqual(['scammer@ybl']);
    expect(res.emails).toEqual(['hr@example.com']);
    expect(res.phones.length).toBeGreaterThanOrEqual(1);
    expect(res.wallets).toHaveLength(1);
    expect(res.cues.map((c) => c.label)).toEqual(
      expect.arrayContaining(['OTP / PIN request', 'Urgency pressure', 'Upfront fee / payment']),
    );
  });

  it('detects punycode and risky TLDs', () => {
    const res = extractPreview('Check https://xn--sbi-kyc.xyz/login now');
    expect(res.urls[0]?.flags).toEqual(expect.arrayContaining(['punycode', 'risky-tld']));
    expect(res.flaggedUrlCount).toBe(1);
  });

  it('reads defanged and bare-domain links but not abbreviations or amounts', () => {
    const res = extractPreview(
      'Pay at hxxp://kyc-update[.]xyz/pay or sbi-verify.top/login, e.g. Rs.500 today. Mr.Shah',
    );
    expect(res.urls.map((u) => u.raw)).toEqual([
      'hxxp://kyc-update[.]xyz/pay',
      'sbi-verify.top/login',
    ]);
    expect(res.urls[0]?.flags).toEqual(expect.arrayContaining(['http', 'risky-tld']));
    expect(res.urls[1]?.flags).toContain('risky-tld');
    // Defanging the text keeps the links recognisable to the preview
    expect(extractPreview(defangText('Visit https://bit.ly/x')).urls[0]?.flags).toContain(
      'shortener',
    );
  });

  it('defangs http and https URLs safely', () => {
    expect(defangText('Open https://evil.example.com/a and http://foo.xyz')).toBe(
      'Open hxxps://evil[.]example[.]com/a and hxxp://foo[.]xyz',
    );
  });
});

describe('csvCell', () => {
  it('quotes values and neutralizes formula injection prefixes', () => {
    expect(csvCell('hello')).toBe('"hello"');
    expect(csvCell('a "quote"')).toBe('"a ""quote"""');
    expect(csvCell('=SUM(A1:A2)')).toBe('"\'=SUM(A1:A2)"');
    expect(csvCell(null)).toBe('""');
  });
});
