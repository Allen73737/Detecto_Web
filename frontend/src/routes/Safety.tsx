import {
  CreditCard,
  FileText,
  Fingerprint,
  Globe,
  History as HistoryIcon,
  KeyRound,
  Mail,
  QrCode,
  ShieldCheck,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Scanner } from '@/components/scanner/Scanner';
import { Card, CardContent, CardHeader, CardTitle, Input } from '@/components/ui/primitives';
import { readHistory } from '@/lib/session';
import { NotFound } from './NotFound';

interface Center {
  id: string;
  title: string;
  Icon: LucideIcon;
  intro: string;
  scanner?: string; // placeholder text => shows the shared scanner
  tips: string[];
}

const CENTERS: Center[] = [
  {
    id: 'email',
    title: 'Email security',
    Icon: Mail,
    intro:
      'Check a suspicious email. For the most complete check, save it as .eml (in Gmail: ⋮ → Download message) and drop it in — headers let Detecto check SPF/DKIM/DMARC and spoofed senders.',
    scanner: 'Paste the email text or drop the .eml file…',
    tips: [
      'Look at the actual sender address, not just the display name.',
      'Hover over links before clicking; the text can differ from the destination.',
      'Banks and employers never ask for passwords, OTPs or fees by email.',
      'Unexpected attachments (especially .html, .zip, .iso, macro documents) are a common malware route.',
    ],
  },
  {
    id: 'website',
    title: 'Website safety',
    Icon: Globe,
    intro:
      'Check a link before you open it. Detecto looks for lookalike domains, known phishing listings, recent registration, TLS problems and fake login pages — without running any of the site’s code.',
    scanner: 'Paste the link (URL) you want to check…',
    tips: [
      'Type important addresses (your bank, UPI app) yourself or use the official app.',
      'A padlock only means the connection is encrypted — phishing sites have padlocks too.',
      'New domains are common in scams, but many honest sites are new as well.',
    ],
  },
  {
    id: 'document',
    title: 'Document safety',
    Icon: FileText,
    intro:
      'Check PDFs, Word documents and ZIP files. Detecto inspects them statically: macros, scripts and embedded files are flagged but never opened or run.',
    scanner: 'Drop the document, or paste its text…',
    tips: [
      'Never click “Enable content/macros” in documents you did not expect.',
      'Offer letters that ask for a fee, deposit or bank details are fake.',
      'If a document “needs” a special viewer or password from the sender, be suspicious.',
    ],
  },
  {
    id: 'qr-payment',
    title: 'QR & payment safety',
    Icon: QrCode,
    intro:
      'Upload a QR code or payment screenshot. Detecto decodes QR payloads, checks any link, and flags UPI payment requests.',
    scanner: 'Drop the QR code image or payment screenshot…',
    tips: [
      'Scanning a UPI QR code always sends money — you never scan to receive.',
      'Your UPI PIN is only needed to pay, never to receive a refund or prize.',
      'Check the payee name shown in your UPI app before confirming.',
      'Confirm payments you receive in your own bank app, not from screenshots.',
    ],
  },
  {
    id: 'identity',
    title: 'Identity protection',
    Icon: Fingerprint,
    intro:
      'Scammers use your documents to open accounts, take loans or impersonate you. Be careful what you share.',
    tips: [
      'Do not send Aadhaar, PAN, passport or selfies with ID to unknown recruiters, sellers or “officials”.',
      'Mask your Aadhaar (use the masked e-Aadhaar) when you must share it.',
      'Lock your Aadhaar biometrics in the mAadhaar app when not needed.',
      'Check your credit report regularly for loans you did not take.',
      'Breach checking (has my email leaked?) is planned and not yet built in Detecto.',
    ],
  },
  {
    id: 'account',
    title: 'Account security',
    Icon: KeyRound,
    intro: 'Strong, unique passwords and two-factor authentication stop most account takeovers.',
    tips: [
      'Use a password manager and a different password for every important account.',
      'Turn on two-factor authentication — prefer an authenticator app over SMS.',
      'Never read OTPs aloud to callers, even if they claim to be from your bank.',
      'Review logged-in devices on your email, WhatsApp and banking apps.',
    ],
  },
  {
    id: 'social',
    title: 'Social media safety',
    Icon: Users,
    intro:
      'Fake profiles, romance scams, task scams and hijacked friends’ accounts are common on social platforms. Paste the message to check it.',
    scanner: 'Paste the message, profile text or link…',
    tips: [
      'If a “friend” suddenly asks for money or an OTP, call them on a known number first.',
      'Part-time “like and earn” or review tasks that later need deposits are scams.',
      'People you have never met in person asking for money is the core romance-scam pattern.',
      'Make your friend list and phone number private to reduce targeting.',
    ],
  },
  {
    id: 'financial',
    title: 'Financial scam check',
    Icon: CreditCard,
    intro:
      'KYC updates, investment tips, instant loans, lottery wins and “digital arrest” calls are the most common financial scams. Check any message about money here.',
    scanner: 'Paste the message about money, KYC, investment or a loan…',
    tips: [
      'No police, CBI, customs or court conducts a “digital arrest” over video call.',
      'Guaranteed or very high returns are a hallmark of investment fraud; check SEBI registration.',
      'Report money lost to fraud at cybercrime.gov.in or call 1930 immediately — speed matters.',
    ],
  },
];

const CHECKLIST = [
  'Two-factor authentication is on for my email',
  'Two-factor authentication is on for my banking / UPI apps',
  'I use a password manager or unique passwords',
  'My phone has a screen lock and automatic updates',
  'My WhatsApp has two-step verification enabled',
  'My Aadhaar biometrics are locked when not in use',
  'I know to call 1930 / use cybercrime.gov.in if I lose money',
];
const CHECK_KEY = 'detecto.safety.checklist';

function SecurityMonitor() {
  const [done, setDone] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(CHECK_KEY) ?? '[]') as string[];
    } catch {
      return [];
    }
  });
  const toggle = (item: string) => {
    const next = done.includes(item) ? done.filter((d) => d !== item) : [...done, item];
    setDone(next);
    try {
      localStorage.setItem(CHECK_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>Personal security monitor</CardTitle>
        <p className="text-xs text-muted-foreground">
          A self-check stored only in this browser. {done.length} of {CHECKLIST.length} done.
        </p>
      </CardHeader>
      <CardContent>
        <div className="mb-3 h-2 rounded-full bg-secondary" aria-hidden="true">
          <div
            className="h-2 rounded-full bg-primary"
            style={{ width: `${(done.length / CHECKLIST.length) * 100}%` }}
          />
        </div>
        <ul className="space-y-2 text-sm">
          {CHECKLIST.map((c) => (
            <li key={c}>
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={done.includes(c)}
                  onChange={() => toggle(c)}
                  className="mt-1 accent-[hsl(var(--primary))]"
                />
                {c}
              </label>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

/** Local-only estimate (the password never leaves the browser). */
export function estimatePassword(pw: string): { score: number; label: string; notes: string[] } {
  const notes: string[] = [];
  let pool = 0;
  if (/[a-z]/.test(pw)) pool += 26;
  if (/[A-Z]/.test(pw)) pool += 26;
  if (/\d/.test(pw)) pool += 10;
  if (/[^A-Za-z0-9]/.test(pw)) pool += 33;
  let bits = pw.length * Math.log2(Math.max(pool, 1));
  if (/(.)\1{2,}/.test(pw)) {
    bits -= 10;
    notes.push('Avoid repeated characters.');
  }
  if (/^(password|qwerty|123456|admin|welcome|india|iloveyou)/i.test(pw)) {
    bits = Math.min(bits, 10);
    notes.push('Starts with a very common password.');
  }
  if (/(19|20)\d{2}/.test(pw)) notes.push('Years and birthdays are easy to guess.');
  if (pw.length < 12)
    notes.push('Use at least 12 characters (a passphrase of 4+ random words works well).');
  const score = bits < 28 ? 0 : bits < 36 ? 1 : bits < 60 ? 2 : bits < 80 ? 3 : 4;
  return { score, label: ['Very weak', 'Weak', 'Fair', 'Strong', 'Very strong'][score]!, notes };
}

function PasswordCheck() {
  const [pw, setPw] = useState('');
  const r = useMemo(() => estimatePassword(pw), [pw]);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Password strength (local only)</CardTitle>
        <p className="text-xs text-muted-foreground">
          Checked in your browser. Nothing is sent anywhere.
        </p>
      </CardHeader>
      <CardContent className="space-y-2">
        <label htmlFor="pw" className="sr-only">
          Password to check
        </label>
        <Input
          id="pw"
          type="password"
          autoComplete="off"
          value={pw}
          onChange={(e) => setPw(e.target.value)}
          placeholder="Type a password to test"
        />
        {pw && (
          <div role="status">
            <p className="text-sm font-medium">{r.label}</p>
            <ul className="list-disc pl-5 text-xs text-muted-foreground">
              {r.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function ActivityCenter() {
  const items = readHistory();
  const counts: Record<string, number> = {};
  for (const h of items) counts[h.verdict] = (counts[h.verdict] ?? 0) + 1;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Security activity</CardTitle>
        <p className="text-xs text-muted-foreground">
          From your local scan history (this browser only).
        </p>
      </CardHeader>
      <CardContent className="text-sm">
        {items.length === 0 ? (
          <p className="text-muted-foreground">No scans yet.</p>
        ) : (
          <>
            <p>{items.length} scans kept locally.</p>
            <ul className="mt-2 flex flex-wrap gap-2">
              {Object.entries(counts).map(([v, n]) => (
                <li key={v} className="rounded border px-2 py-1 text-xs">
                  {v}: {n}
                </li>
              ))}
            </ul>
            <Link to="/history" className="mt-3 inline-block text-primary hover:underline">
              Open full history
            </Link>
          </>
        )}
      </CardContent>
    </Card>
  );
}

export function SafetyHub() {
  return (
    <section aria-labelledby="safety-title" className="space-y-6">
      <div>
        <h1 id="safety-title" className="text-2xl font-semibold">
          Digital safety suite
        </h1>
        <p className="mt-1 text-muted-foreground">
          Practical checks and guidance. Every center uses the same Detecto analysis engine.
        </p>
      </div>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {CENTERS.map((c) => (
          <li key={c.id}>
            <Link
              to={`/safety/${c.id}`}
              className="flex h-full gap-3 rounded-lg border p-4 hover:border-primary"
            >
              <c.Icon aria-hidden="true" className="h-6 w-6 shrink-0 text-primary" />
              <span>
                <span className="block font-medium">{c.title}</span>
                <span className="text-sm text-muted-foreground">{c.intro.split('.')[0]}.</span>
              </span>
            </Link>
          </li>
        ))}
        <li>
          <Link
            to="/safety/activity"
            className="flex h-full gap-3 rounded-lg border p-4 hover:border-primary"
          >
            <HistoryIcon aria-hidden="true" className="h-6 w-6 shrink-0 text-primary" />
            <span>
              <span className="block font-medium">Security activity center</span>
              <span className="text-sm text-muted-foreground">
                Your recent checks, stored locally.
              </span>
            </span>
          </Link>
        </li>
      </ul>
      <div className="grid gap-6 lg:grid-cols-2">
        <SecurityMonitor />
        <ActivityCenter />
      </div>
    </section>
  );
}

export function SafetyCenter() {
  const { center = '' } = useParams();
  if (center === 'activity')
    return (
      <section className="mx-auto max-w-3xl space-y-6">
        <h1 className="text-2xl font-semibold">Security activity center</h1>
        <ActivityCenter />
        <SecurityMonitor />
      </section>
    );
  const c = CENTERS.find((x) => x.id === center);
  if (!c) return <NotFound />;
  return (
    <section aria-labelledby="center-title" className="mx-auto max-w-3xl space-y-6">
      <p className="text-xs text-muted-foreground">
        <Link to="/safety" className="hover:underline">
          Safety suite
        </Link>{' '}
        / {c.title}
      </p>
      <h1 id="center-title" className="flex items-center gap-2 text-2xl font-semibold">
        <c.Icon aria-hidden="true" className="h-6 w-6 text-primary" />
        {c.title}
      </h1>
      <p className="text-muted-foreground">{c.intro}</p>
      {c.scanner && <Scanner placeholder={c.scanner} />}
      {c.id === 'account' && <PasswordCheck />}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck aria-hidden="true" className="h-4 w-4 text-primary" />
            Good habits
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {c.tips.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </section>
  );
}
