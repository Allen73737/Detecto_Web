import {
  ArrowUpRight,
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
import { PageHeader } from '@/components/layout/PageHeader';
import { Reveal, Stagger, StaggerItem, Tilt } from '@/components/motion';
import { Scanner } from '@/components/scanner/Scanner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, Input } from '@/components/ui/primitives';
import { api, type ReputationResult } from '@/lib/api';
import { CATEGORY_LABEL } from '@/lib/format';
import { pwnedCount } from '@/lib/pwned';
import { readHistory } from '@/lib/session';
import { cn } from '@/lib/utils';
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
      'Email breach lookup is not built into Detecto (it needs a paid key): search your email yourself at haveibeenpwned.com. Passwords can be checked privately under Account security.',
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
        <div className="mb-4 h-2 overflow-hidden rounded-full bg-secondary" aria-hidden="true">
          <div
            className="h-2 rounded-full bg-primary transition-[width] duration-700 ease-out-expo"
            style={{ width: `${(done.length / CHECKLIST.length) * 100}%` }}
          />
        </div>
        <ul className="space-y-2 text-sm">
          {CHECKLIST.map((c) => (
            <li key={c}>
              <label className="group flex cursor-pointer items-start gap-3 rounded-lg p-2 transition-colors hover:bg-secondary">
                <input
                  type="checkbox"
                  checked={done.includes(c)}
                  onChange={() => toggle(c)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[hsl(var(--primary))] transition-transform group-active:scale-90"
                />
                <span
                  className={
                    done.includes(c)
                      ? 'text-muted-foreground line-through decoration-primary/60'
                      : ''
                  }
                >
                  {c}
                </span>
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

type Breach =
  | { state: 'idle' }
  | { state: 'checking' }
  | { state: 'found'; count: number }
  | { state: 'not-found' }
  | { state: 'error'; message: string };

function ReputationCheck() {
  const [value, setValue] = useState('');
  const [result, setResult] = useState<ReputationResult | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const check = async () => {
    setBusy(true);
    setError('');
    setResult(null);
    try {
      setResult(await api.reputation(value));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The lookup could not be completed.');
    } finally {
      setBusy(false);
    }
  };
  const label = { upi: 'UPI ID', phone: 'Phone number', email: 'E-mail address' };
  return (
    <Card>
      <CardHeader>
        <CardTitle>Check a UPI ID, phone number or e-mail</CardTitle>
        <p className="text-xs text-muted-foreground">
          Searches only reports that a Detecto reviewer has verified.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        <label htmlFor="rep-value" className="sr-only">
          UPI ID, phone number or e-mail
        </label>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void check();
          }}
        >
          <Input
            id="rep-value"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="name@okaxis or 98765 43210"
            autoComplete="off"
          />
          <Button type="submit" disabled={value.trim().length < 3 || busy}>
            Check
          </Button>
        </form>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        {result && (
          <div role="status" className="space-y-1 text-sm">
            {result.status === 'reported' ? (
              <p className="font-medium text-red-700">
                {label[result.type]} {result.value} has been reported as a scam.
              </p>
            ) : (
              <p className="font-medium">
                No verified reports for this {label[result.type].toLowerCase()}.
              </p>
            )}
            {result.blacklisted.map((b, i) => (
              <p key={i}>On Detecto&apos;s reviewed blacklist: {b.reason}</p>
            ))}
            {result.scamReports > 0 && (
              <p>
                In {result.scamReports} verified scam report(s):{' '}
                {Object.entries(result.categories)
                  .map(([k, n]) => `${CATEGORY_LABEL[k] ?? k} × ${n}`)
                  .join(', ')}
              </p>
            )}
            <p className="text-xs text-muted-foreground">{result.note}</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function PasswordCheck() {
  const [pw, setPw] = useState('');
  const [breach, setBreach] = useState<Breach>({ state: 'idle' });
  const r = useMemo(() => estimatePassword(pw), [pw]);
  const check = async () => {
    setBreach({ state: 'checking' });
    try {
      const count = await pwnedCount(pw);
      setBreach(count > 0 ? { state: 'found', count } : { state: 'not-found' });
    } catch (e) {
      setBreach({
        state: 'error',
        message: e instanceof Error ? e.message : 'The breach check could not be completed.',
      });
    }
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>Password check</CardTitle>
        <p className="text-xs text-muted-foreground">
          Strength is estimated in your browser. The optional breach check sends only the first 5
          characters of a SHA-1 hash of the password — never the password itself.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        <label htmlFor="pw" className="sr-only">
          Password to check
        </label>
        <Input
          id="pw"
          type="password"
          autoComplete="off"
          value={pw}
          onChange={(e) => {
            setPw(e.target.value);
            setBreach({ state: 'idle' });
          }}
          placeholder="Type a password to test"
        />
        {pw && (
          <div role="status" className="space-y-3">
            <div>
              <div className="flex items-center gap-3">
                <p className="text-sm font-medium">{r.label}</p>
                <span aria-hidden="true" className="flex flex-1 gap-1">
                  {[0, 1, 2, 3, 4].map((i) => (
                    <span
                      key={i}
                      className={cn(
                        'h-1.5 flex-1 transition-colors duration-300',
                        i <= r.score
                          ? r.score < 2
                            ? 'bg-destructive'
                            : r.score < 3
                              ? 'bg-warning'
                              : 'bg-primary'
                          : 'bg-foreground/10',
                      )}
                    />
                  ))}
                </span>
              </div>
              <ul className="mt-1 list-disc pl-5 text-xs text-muted-foreground">
                {r.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            </div>
            <div className="flex flex-wrap items-center gap-3 border-t border-dashed pt-3">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={breach.state === 'checking'}
                onClick={() => void check()}
              >
                {breach.state === 'checking' ? 'Checking…' : 'Check known breaches'}
              </Button>
              {breach.state === 'found' && (
                <p className="text-sm font-medium text-destructive">
                  Found in known breaches {breach.count.toLocaleString()} times. Do not use it.
                </p>
              )}
              {breach.state === 'not-found' && (
                <p className="text-sm text-muted-foreground">
                  Not in the Have I Been Pwned password list. That does not make it strong or safe.
                </p>
              )}
              {breach.state === 'error' && (
                <p className="text-sm text-warning">Could not check: {breach.message}</p>
              )}
            </div>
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

function CenterCard({
  to,
  Icon,
  title,
  body,
}: {
  to: string;
  Icon: LucideIcon;
  title: string;
  body: string;
}) {
  return (
    <StaggerItem as="li">
      <Tilt max={4} className="h-full">
        <Link to={to} className="spotlight surface surface-hover group flex h-full flex-col p-6">
          <div className="flex items-start justify-between">
            <span className="grid h-11 w-11 place-items-center rounded-lg border border-primary/25 bg-accent text-primary transition-transform duration-500 ease-spring group-hover:-rotate-6 group-hover:scale-110">
              <Icon aria-hidden="true" className="h-5 w-5" />
            </span>
            <ArrowUpRight
              aria-hidden="true"
              className="h-4 w-4 text-muted-foreground transition-all duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-primary"
            />
          </div>
          <span className="mt-6 block text-lg font-semibold tracking-tight">{title}</span>
          <span className="mt-1 text-sm leading-relaxed text-muted-foreground">{body}</span>
        </Link>
      </Tilt>
    </StaggerItem>
  );
}

export function SafetyHub() {
  return (
    <section aria-labelledby="safety-title" className="space-y-6">
      <PageHeader
        id="safety-title"
        eyebrow="Safety suite"
        title={<>Digital safety suite</>}
        description="Practical checks and guidance. Every center uses the same Detecto analysis engine."
      />
      <Stagger as="ul" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {CENTERS.map((c) => (
          <CenterCard
            key={c.id}
            to={`/safety/${c.id}`}
            Icon={c.Icon}
            title={c.title}
            body={`${c.intro.split('.')[0]}.`}
          />
        ))}
        <CenterCard
          to="/safety/activity"
          Icon={HistoryIcon}
          title="Security activity center"
          body="Your recent checks, stored locally."
        />
      </Stagger>
      <Reveal className="grid gap-6 lg:grid-cols-2">
        <SecurityMonitor />
        <ActivityCenter />
      </Reveal>
    </section>
  );
}

export function SafetyCenter() {
  const { center = '' } = useParams();
  if (center === 'activity')
    return (
      <section aria-labelledby="activity-title" className="space-y-6">
        <PageHeader
          id="activity-title"
          eyebrow={
            <Link to="/safety" className="hover:text-foreground">
              Safety suite
            </Link>
          }
          title="Security activity center"
        />
        <div className="grid gap-6 lg:grid-cols-2">
          <ActivityCenter />
          <SecurityMonitor />
        </div>
      </section>
    );
  const c = CENTERS.find((x) => x.id === center);
  if (!c) return <NotFound />;
  return (
    <section aria-labelledby="center-title" className="space-y-6">
      <PageHeader
        id="center-title"
        eyebrow={
          <span>
            <Link to="/safety" className="hover:text-foreground">
              Safety suite
            </Link>{' '}
            / {c.title}
          </span>
        }
        title={
          <span className="flex items-center gap-4">
            <span className="grid h-14 w-14 shrink-0 place-items-center rounded-lg border bg-card text-primary">
              <c.Icon aria-hidden="true" className="h-7 w-7" />
            </span>
            {c.title}
          </span>
        }
        description={c.intro}
      />
      <div
        className={
          c.scanner || c.id === 'account' ? 'grid items-start gap-6 lg:grid-cols-[1.4fr_1fr]' : ''
        }
      >
        {(c.scanner || c.id === 'account') && (
          <div className="space-y-6">
            {c.scanner && <Scanner placeholder={c.scanner} />}
            {(c.id === 'qr-payment' || c.id === 'financial') && <ReputationCheck />}
            {c.id === 'account' && <PasswordCheck />}
          </div>
        )}
        <Reveal delay={0.1}>
          <Card className="lg:sticky lg:top-28">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck aria-hidden="true" className="h-4 w-4 text-primary" />
                Good habits
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-3 text-sm">
                {c.tips.map((t, i) => (
                  <li key={t} className="flex gap-3">
                    <span className="font-mono text-xs text-primary">
                      {String(i + 1).padStart(2, '0')}
                    </span>
                    <span className="leading-relaxed">{t}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </Reveal>
      </div>
    </section>
  );
}
