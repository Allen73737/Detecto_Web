// Lightweight, strictly local (in-browser) pre-scan indicator extraction.
// Nothing here leaves the device and nothing here is a final verdict — it gives immediate
// situational awareness while the user composes a scan.

export type UrlFlag = 'shortener' | 'ip-host' | 'punycode' | 'at-trick' | 'risky-tld' | 'http';

export interface PreviewUrl {
  raw: string;
  flags: UrlFlag[];
}

export interface PreviewResult {
  urls: PreviewUrl[];
  upiIds: string[];
  phones: string[];
  emails: string[];
  wallets: string[];
  cues: { label: string; group: 'urgency' | 'auth' | 'money' | 'access' | 'lure' }[];
  totalIndicators: number;
  flaggedUrlCount: number;
}

const SHORTENERS = new Set([
  'bit.ly',
  'tinyurl.com',
  't.co',
  'cutt.ly',
  'rb.gy',
  'is.gd',
  'shorturl.at',
  'goo.gl',
  'ow.ly',
  'tiny.cc',
  't.ly',
  's.id',
  'rebrand.ly',
  'buff.ly',
]);

const RISKY_TLDS = new Set([
  'xyz',
  'top',
  'click',
  'buzz',
  'tk',
  'ml',
  'ga',
  'cf',
  'gq',
  'vip',
  'icu',
  'rest',
  'loan',
  'win',
  'bid',
]);

const UPI_HANDLES = new Set([
  'ybl',
  'okaxis',
  'okhdfcbank',
  'okicici',
  'oksbi',
  'paytm',
  'ibl',
  'axl',
  'upi',
  'apl',
  'sbi',
  'hdfcbank',
  'icici',
  'kotak',
  'fbl',
  'indus',
  'airtel',
  'jio',
  'pingpay',
  'freecharge',
  'slice',
  'jupiteraxis',
  'postbank',
  'barodampay',
  'naviaxis',
  'ptsbi',
  'ptaxis',
  'pthdfc',
  'ptyes',
]);

// Links with a scheme (also defanged hxxp://), www., or a bare domain followed by a path such as
// sbi-kyc-update.top/pay. A bare domain needs the "/" so "e.g." or "Rs.500" never match.
const URL_RE =
  /\b(?:(?:https?|hxxps?):\/\/|www\.)(?:\[\.\]|[^\s<>"')[\]])+|\b[a-z0-9-]+(?:(?:\.|\[\.\])[a-z0-9-]+)*(?:\.|\[\.\])[a-z]{2,24}\/(?:\[\.\]|[^\s<>"')[\]])*/gi;
const HANDLE_RE = /\b[a-z0-9._-]{2,64}@([a-z0-9.-]{2,40})\b/gi;
const PHONE_RE = /(?:\+?\d{1,3}[\s-]?)?(?:\(?\d{3,5}\)?[\s-]?)?\d{3,5}[\s-]?\d{4}\b/g;
const WALLET_RE = /\b(?:bc1[a-z0-9]{25,62}|0x[a-fA-F0-9]{40})\b/g;

const CUE_PATTERNS: {
  label: string;
  group: PreviewResult['cues'][number]['group'];
  re: RegExp;
}[] = [
  { label: 'OTP / PIN request', group: 'auth', re: /\b(?:otp|mpin|upi\s*pin|cvv|passcode)\b/i },
  {
    label: 'KYC / suspension',
    group: 'auth',
    re: /\b(?:kyc|account\s*(?:will\s*be\s*)?(?:blocked|suspended|deactivated)|pan\s*(?:update|link)|aadhaar)\b/i,
  },
  {
    label: 'Urgency pressure',
    group: 'urgency',
    re: /\b(?:urgent|immediately|within\s+\d+\s*(?:min|mins|minutes|hr|hrs|hours)|today\s+only|last\s+chance|final\s+notice)\b/i,
  },
  {
    label: 'Upfront fee / payment',
    group: 'money',
    re: /\b(?:registration\s*fee|processing\s*(?:fee|charge)|security\s*deposit|customs?\s*fee|pay\s*(?:rs\.?|inr|₹)?\s*\d+)\b/i,
  },
  {
    label: 'Prize / lottery lure',
    group: 'lure',
    re: /\b(?:you\s+(?:have\s+)?won|lucky\s+draw|kbc|jackpot|cashback\s*claim|gift\s*voucher)\b/i,
  },
  {
    label: 'Remote-access app',
    group: 'access',
    re: /\b(?:anydesk|teamviewer|quicksupport|rustdesk|screen\s*share|apk)\b/i,
  },
  {
    label: 'Authority / legal threat',
    group: 'urgency',
    re: /\b(?:digital\s*arrest|cbi|cyber\s*cell|police\s*case|narcotics|court\s*notice|electricity\s*(?:bill|cut|disconnect))\b/i,
  },
  {
    label: 'Job / task lure',
    group: 'lure',
    re: /\b(?:work\s*from\s*home|part[\s-]*time\s*job|data\s*entry|daily\s*income|telegram\s*(?:hr|task)|youtube\s*like)\b/i,
  },
];

function unique(items: string[], limit = 12): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const key = item.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(item);
      if (out.length >= limit) break;
    }
  }
  return out;
}

function inspectUrl(raw: string): PreviewUrl {
  const cleaned = raw.replace(/[.,;:!?]+$/, '');
  const refanged = cleaned.replace(/^hxxp/i, 'http').replace(/\[\.\]/g, '.'); // read defanged links
  const flags: UrlFlag[] = [];
  const withScheme = /^https?:\/\//i.test(refanged) ? refanged : `https://${refanged}`;
  if (/^http:\/\//i.test(refanged)) flags.push('http');
  if (refanged.includes('@')) flags.push('at-trick');
  try {
    const host = new URL(withScheme).hostname.toLowerCase().replace(/^www\./, '');
    if (SHORTENERS.has(host)) flags.push('shortener');
    if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) flags.push('ip-host');
    if (host.includes('xn--')) flags.push('punycode');
    const tld = host.split('.').pop() ?? '';
    if (RISKY_TLDS.has(tld)) flags.push('risky-tld');
  } catch {
    /* keep raw URL without extra flags */
  }
  return { raw: cleaned, flags };
}

export function extractPreview(text: string): PreviewResult {
  if (!text.trim()) {
    return {
      urls: [],
      upiIds: [],
      phones: [],
      emails: [],
      wallets: [],
      cues: [],
      totalIndicators: 0,
      flaggedUrlCount: 0,
    };
  }

  const rawUrls = unique(text.match(URL_RE) ?? [], 8);
  const urls = rawUrls.map(inspectUrl);

  const upiRaw: string[] = [];
  const emailRaw: string[] = [];
  for (const m of text.matchAll(HANDLE_RE)) {
    const full = m[0];
    const domain = (m[1] ?? '').toLowerCase();
    if (UPI_HANDLES.has(domain)) upiRaw.push(full);
    else if (domain.includes('.')) emailRaw.push(full);
  }

  const phones = unique(
    (text.match(PHONE_RE) ?? [])
      .map((p) => p.trim())
      .filter((p) => {
        const digits = p.replace(/\D/g, '');
        return digits.length >= 10 && digits.length <= 13;
      }),
    8,
  );

  const wallets = unique(text.match(WALLET_RE) ?? [], 6);
  const upiIds = unique(upiRaw, 8);
  const emails = unique(emailRaw, 8);
  const cues = CUE_PATTERNS.filter((c) => c.re.test(text)).map(({ label, group }) => ({
    label,
    group,
  }));

  const flaggedUrlCount = urls.filter((u) => u.flags.length > 0).length;
  const totalIndicators =
    urls.length + upiIds.length + emails.length + phones.length + wallets.length + cues.length;

  return { urls, upiIds, phones, emails, wallets, cues, totalIndicators, flaggedUrlCount };
}

/** Safely neutralizes URLs in text so analysts can share or paste them without accidental clicks. */
export function defangText(text: string): string {
  return text.replace(URL_RE, (match) =>
    match
      .replace(/^https:\/\//i, 'hxxps://')
      .replace(/^http:\/\//i, 'hxxp://')
      .replace(/\./g, '[.]'),
  );
}
