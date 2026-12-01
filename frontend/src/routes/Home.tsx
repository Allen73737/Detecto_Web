import { useQuery } from '@tanstack/react-query';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ArrowRight,
  ArrowUpRight,
  Ban,
  Code2,
  Eye,
  Gauge,
  Lock,
  Puzzle,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  CountUp,
  EASE,
  Reveal,
  Stagger,
  StaggerItem,
  trackPointer,
  WordReveal,
} from '@/components/motion';
import { Scanner } from '@/components/scanner/Scanner';
import { api } from '@/lib/api';
import { categoryLabel } from '@/lib/format';
import { cn } from '@/lib/utils';

/** Calm section intro: small eyebrow, headline, optional one-paragraph lede. */
function SectionHeading({
  id,
  eyebrow,
  title,
  lede,
}: {
  id: string;
  eyebrow: string;
  title: ReactNode;
  lede?: ReactNode;
}) {
  return (
    <Reveal className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:items-end lg:gap-12">
      <div>
        <p className="eyebrow mb-3">
          <span className="h-1.5 w-1.5 rounded-full bg-primary" />
          {eyebrow}
        </p>
        <h2
          id={id}
          className="display text-[clamp(2.2rem,4.4vw,3.9rem)] font-extrabold uppercase leading-[0.92] tracking-[-0.01em]"
        >
          {title}
        </h2>
      </div>
      {lede && <p className="text-[15.5px] leading-relaxed text-muted-foreground">{lede}</p>}
    </Reveal>
  );
}

/* ---------------------------------- Hero --------------------------------- */

const STATS = [
  { value: 28, decimals: 0, suffix: '', label: 'detection rules' },
  { value: 0.951, decimals: 3, suffix: '', label: 'text-model F1 (UCI SMS)' },
  { value: 24, decimals: 0, suffix: 'h', label: 'until reports are deleted' },
];

function Hero() {
  const reduce = useReducedMotion();
  const rise = (d: number) => ({
    initial: reduce ? false : { opacity: 0, y: 16 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.8, delay: d, ease: EASE },
  });
  return (
    <section
      aria-labelledby="hero-title"
      // Fills the first screen (viewport minus the 72px header) so the next section stays below it.
      className="relative isolate -mt-6 flex flex-col pb-8 pt-4 sm:-mt-8 lg:min-h-[calc(100svh-72px)] lg:pb-10 lg:pt-6"
    >
      <div className="grid flex-1 gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] 2xl:gap-x-20">
        <div className="flex flex-col justify-between gap-10 lg:py-4">
          <div>
            <motion.p {...rise(0)} className="eyebrow-pill">
              <span className="live-dot" aria-hidden="true" />
              Free · Open source · No login
            </motion.p>
            <h1
              id="hero-title"
              className="display mt-7 text-[clamp(3.3rem,6.6vw,9.5rem)] font-black uppercase leading-[0.86] tracking-[-0.015em]"
            >
              <WordReveal
                text="Check Before You Trust."
                delay={0.1}
                wordClassName={(w) => (w === 'Before' ? 'accent-word' : undefined)}
              />
            </h1>
            <motion.p
              {...rise(0.45)}
              className="mt-7 max-w-xl text-[17px] leading-relaxed text-muted-foreground lg:text-[19px]"
            >
              Paste a message or link, or drop in a screenshot, QR code, PDF or email. Detecto
              explains what looks suspicious, why, and what to do next.
            </motion.p>
            <motion.ul {...rise(0.6)} className="mt-7 flex flex-wrap gap-2">
              {['Explains every finding', 'Never “safe” without proof', 'Deleted in 24 h'].map(
                (t) => (
                  <li
                    key={t}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-[13px] text-foreground/80 transition-colors duration-300 hover:border-primary/40 hover:text-foreground"
                  >
                    <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5 text-primary" />
                    {t}
                  </li>
                ),
              )}
            </motion.ul>
          </div>

          <motion.div {...rise(0.75)} className="hidden flex-col gap-6 lg:flex">
            <dl className="surface grid max-w-xl grid-cols-3 divide-x divide-border py-5">
              {STATS.map((s) => (
                <div key={s.label} className="px-5">
                  <dt className="sr-only">{s.label}</dt>
                  <dd className="display text-[2.3rem] font-extrabold leading-none">
                    <CountUp value={s.value} decimals={s.decimals} suffix={s.suffix} />
                  </dd>
                  <dd
                    aria-hidden="true"
                    className="mt-2 text-[12.5px] leading-snug text-muted-foreground"
                  >
                    {s.label}
                  </dd>
                </div>
              ))}
            </dl>
          </motion.div>
        </div>

        <motion.div
          initial={reduce ? false : { opacity: 0, y: 28, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 1, delay: 0.2, ease: EASE }}
          className="flex min-h-[460px] flex-col"
        >
          <Scanner size="hero" />
          <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 px-1 text-[13px] text-muted-foreground">
            <Lock aria-hidden="true" className="h-3.5 w-3.5 text-primary" />
            Uploads are deleted after analysis, personal details are masked, and reports expire
            after 24 hours.
            <Link to="/privacy" className="link-underline text-foreground">
              Privacy notice
            </Link>
          </p>
        </motion.div>
      </div>

      {/* Stats on small screens sit under the scanner. */}
      <dl className="mt-8 grid grid-cols-3 gap-4 border-t border-foreground/10 pt-5 lg:hidden">
        {STATS.map((s) => (
          <div key={s.label}>
            <dt className="sr-only">{s.label}</dt>
            <dd className="display text-[1.9rem] font-extrabold leading-none">
              <CountUp value={s.value} decimals={s.decimals} suffix={s.suffix} />
            </dd>
            <dd
              aria-hidden="true"
              className="mt-1.5 text-[12px] leading-snug text-muted-foreground"
            >
              {s.label}
            </dd>
          </div>
        ))}
      </dl>

      <motion.a
        href="#how"
        initial={reduce ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1.4, duration: 0.6 }}
        className="group mx-auto mt-8 hidden flex-col items-center gap-2 text-[12px] font-medium uppercase tracking-[0.18em] text-muted-foreground transition-colors hover:text-foreground lg:flex"
      >
        How it works
        <span className="grid h-9 w-6 justify-center rounded-full border border-foreground/20 pt-1.5 transition-colors group-hover:border-primary/60">
          <span className="h-2 w-1 animate-bounce rounded-full bg-primary" />
        </span>
      </motion.a>
    </section>
  );
}

/* ------------------------------ How it works ------------------------------ */

const STEPS: { title: string; body: string }[] = [
  {
    title: 'Recognise',
    body: 'Each input is identified by its file signature, never its extension. A renamed program is rejected.',
  },
  {
    title: 'Extract',
    body: 'Text, OCR, QR codes, links, document structure and email headers — parsed in isolation with limits.',
  },
  {
    title: 'Detect',
    body: 'Transparent rules, a trained text model, URL and domain checks, and threat-intelligence feeds.',
  },
  {
    title: 'Fuse',
    body: 'Signals combine into a 0–100 risk score. Hard evidence, like a phishing-feed listing, sets a minimum.',
  },
  {
    title: 'Explain',
    body: 'Findings, the evidence behind each, highlighted text, limitations and concrete next steps.',
  },
];

function HowItWorks() {
  return (
    <section id="how" aria-labelledby="how-title" className="scroll-mt-24">
      <SectionHeading
        id="how-title"
        eyebrow="How it works"
        title={
          <>
            Five stages. <span className="accent-word">Zero</span> black boxes.
          </>
        }
        lede="Every scan runs the same pipeline, and each stage is reported live while you wait. The progress you see is the engine’s own."
      />
      <Stagger as="ol" className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {STEPS.map((s, i) => (
          <StaggerItem
            as="li"
            key={s.title}
            className="group surface surface-hover p-6"
            onPointerMove={trackPointer}
          >
            <span className="grid h-9 w-9 place-items-center rounded-full border border-primary/30 bg-accent font-mono text-[12px] text-primary transition-all duration-500 group-hover:scale-110 group-hover:bg-primary group-hover:text-primary-foreground">
              {String(i + 1).padStart(2, '0')}
            </span>
            <h3 className="mt-3 text-[1.35rem] font-extrabold uppercase leading-none">{s.title}</h3>
            <p className="mt-3 text-[14px] leading-relaxed text-muted-foreground">{s.body}</p>
          </StaggerItem>
        ))}
      </Stagger>
    </section>
  );
}

/* ------------------------------- Principles ------------------------------- */

function Feature({
  className,
  Icon,
  title,
  children,
  visual,
}: {
  className?: string;
  Icon: LucideIcon;
  title: string;
  children: ReactNode;
  visual?: ReactNode;
}) {
  return (
    <StaggerItem
      onPointerMove={trackPointer}
      className={cn('group surface surface-hover flex flex-col p-6 sm:p-7', className)}
    >
      <span className="grid h-11 w-11 place-items-center rounded-lg border border-primary/25 bg-accent transition-transform duration-500 ease-out-expo group-hover:-rotate-6 group-hover:scale-110">
        <Icon aria-hidden="true" className="h-5 w-5 text-primary" />
      </span>
      <h3 className="mt-4 text-[1.4rem] font-extrabold uppercase leading-none">{title}</h3>
      <p className="mt-3 max-w-lg text-[14.5px] leading-relaxed text-muted-foreground">
        {children}
      </p>
      {visual && <div className="mt-auto pt-6">{visual}</div>}
    </StaggerItem>
  );
}

function HighlightDemo() {
  const parts: [string, boolean][] = [
    ['Your account will be ', false],
    ['blocked today', true],
    ['. ', false],
    ['Share the OTP', true],
    [' sent to you to avoid ', false],
    ['suspension', true],
    ['.', false],
  ];
  let k = 0;
  return (
    <figure className="rounded-lg border border-border bg-background p-4">
      <figcaption className="mb-2 text-[11.5px] uppercase tracking-[0.12em] text-muted-foreground">
        Illustration
      </figcaption>
      <p className="text-[14.5px] leading-[26px]">
        {parts.map(([t, hot], i) =>
          hot ? (
            <motion.mark
              key={i}
              className="rounded-[2px] bg-no-repeat px-0.5 text-foreground"
              style={{
                backgroundImage:
                  'linear-gradient(hsl(var(--destructive) / 0.22), hsl(var(--destructive) / 0.22))',
              }}
              initial={{ backgroundSize: '0% 100%' }}
              whileInView={{ backgroundSize: '100% 100%' }}
              viewport={{ once: true }}
              transition={{ delay: 0.3 + k++ * 0.3, duration: 0.5, ease: EASE }}
            >
              {t}
            </motion.mark>
          ) : (
            <span key={i}>{t}</span>
          ),
        )}
      </p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {['Urgency', 'OTP request', 'Account threat'].map((l) => (
          <span
            key={l}
            className="rounded-full border border-destructive/30 px-2.5 py-0.5 text-[12px] text-destructive"
          >
            {l}
          </span>
        ))}
      </div>
    </figure>
  );
}

function QuantityTable() {
  const q = [
    ['Risk score', '0–100 heuristic'],
    ['Model confidence', 'classifier certainty'],
    ['Fraud probability', 'empty until calibrated'],
    ['External evidence', 'independent sources'],
  ];
  return (
    <table className="w-full text-left text-[13px]">
      <tbody>
        {q.map(([a, b]) => (
          <tr key={a} className="border-t border-foreground/10">
            <th scope="row" className="py-2 pr-3 font-medium">
              {a}
            </th>
            <td className="py-2 text-right text-muted-foreground">{b}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Principles() {
  return (
    <section aria-labelledby="why-title">
      <SectionHeading
        id="why-title"
        eyebrow="Principles"
        title={
          <>
            Explains the <span className="accent-word">why</span>, not just the verdict.
          </>
        }
        lede="Externally verified findings are always kept apart from model predictions, so you know how much to trust each one."
      />
      <Stagger className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-6">
        <Feature
          className="lg:col-span-4"
          Icon={Eye}
          title="Every finding, highlighted"
          visual={<HighlightDemo />}
        >
          Rule matches and the text model’s most influential words are highlighted in the message,
          each linked to the evidence that produced it.
        </Feature>
        <Feature
          className="lg:col-span-2"
          Icon={Gauge}
          title="Four numbers, never blended"
          visual={<QuantityTable />}
        >
          A risk score is not a probability. Each quantity is shown on its own.
        </Feature>
        <Feature className="lg:col-span-2" Icon={Ban} title="Never “safe” without proof">
          Unreadable, unsupported or failed inputs are reported as “could not analyze” — never as
          safe.
        </Feature>
        <Feature className="lg:col-span-2" Icon={ShieldCheck} title="Hard evidence first">
          Phishing-feed listings are matched locally and set a minimum risk. Links are fetched only
          through a guard that blocks private and cloud-metadata addresses.
        </Feature>
        <Feature className="lg:col-span-2" Icon={Lock} title="Private by design">
          Uploads are deleted after analysis, personal details are masked before storage, and
          submitted content never appears in logs.
        </Feature>
      </Stagger>
    </section>
  );
}

/* -------------------------------- Insights -------------------------------- */

/** Only shown when this instance has real data; nothing is rendered for an empty week. */
function RecentInsights() {
  const { data } = useQuery({ queryKey: ['intel-overview'], queryFn: api.intelOverview, retry: 0 });
  const totals: Record<string, number> = {};
  for (const day of data?.trends.slice(-7) ?? [])
    for (const [cat, n] of Object.entries(day.categories))
      if (cat !== 'unknown') totals[cat] = (totals[cat] ?? 0) + n;
  const top = Object.entries(totals)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  if (!top.length) return null;
  const max = Math.max(1, ...top.map(([, n]) => n));
  return (
    <section aria-labelledby="insights">
      <SectionHeading
        id="insights"
        eyebrow="This week"
        title="What this instance is seeing"
        lede="Real counts of detected scam categories over the last 7 days. No content is stored."
      />
      <Reveal className="mt-8 grid gap-x-12 gap-y-1 lg:grid-cols-2">
        {top.map(([cat, n], i) => (
          <div key={cat} className="border-t border-foreground/10 py-3.5">
            <div className="flex items-baseline justify-between gap-3 text-[14.5px]">
              <span className="font-medium">{categoryLabel(cat)}</span>
              <span className="font-mono tabular-nums text-muted-foreground">{n}</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-secondary">
              <motion.div
                className={cn('h-full rounded-full', i === 0 ? 'bg-primary' : 'bg-foreground/60')}
                initial={{ width: 0 }}
                whileInView={{ width: `${(n / max) * 100}%` }}
                viewport={{ once: true }}
                transition={{ duration: 1, delay: i * 0.08, ease: EASE }}
              />
            </div>
          </div>
        ))}
      </Reveal>
      <Link
        to="/intelligence"
        className="link-underline mt-6 inline-flex items-center gap-1.5 text-[14px] font-medium"
      >
        Open Intelligence
        <ArrowRight aria-hidden="true" className="h-4 w-4" />
      </Link>
    </section>
  );
}

/* ------------------------------- More tools ------------------------------- */

const MORE: { to: string; Icon: LucideIcon; title: string; body: string }[] = [
  {
    to: '/safety',
    Icon: ShieldCheck,
    title: 'Safety suite',
    body: 'Guides and checks for email, websites, payments, accounts and more.',
  },
  {
    to: '/developers',
    Icon: Code2,
    title: 'Developer API',
    body: 'The same engine behind scoped keys, with Python and JavaScript SDKs.',
  },
  {
    to: '/about',
    Icon: Puzzle,
    title: 'Browser extension',
    body: 'Right-click any link or selected text to check it. No content scripts.',
  },
];

function MoreTools() {
  return (
    <section aria-label="More from Detecto">
      <Stagger className="grid gap-4 md:grid-cols-3">
        {MORE.map(({ to, Icon, title, body }) => (
          <StaggerItem key={to}>
            <Link
              to={to}
              onPointerMove={trackPointer}
              className="group surface surface-hover flex h-full items-start gap-4 p-5 hover:-translate-y-1"
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-primary/25 bg-accent transition-transform duration-500 ease-out-expo group-hover:scale-110">
                <Icon aria-hidden="true" className="h-5 w-5 text-primary" />
              </span>
              <span className="min-w-0">
                <span className="flex items-center gap-1.5 text-[15.5px] font-semibold">
                  {title}
                  <ArrowUpRight
                    aria-hidden="true"
                    className="h-4 w-4 text-muted-foreground transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-foreground"
                  />
                </span>
                <span className="mt-1 block text-[13.5px] leading-relaxed text-muted-foreground">
                  {body}
                </span>
              </span>
            </Link>
          </StaggerItem>
        ))}
      </Stagger>
    </section>
  );
}

/* ----------------------------------- CTA ---------------------------------- */

function FinalCta() {
  return (
    <Reveal className="relative isolate flex flex-col gap-6 overflow-hidden rounded-xl border border-primary/20 bg-deep p-8 text-white sm:p-12 lg:flex-row lg:items-end lg:justify-between">
      <div>
        <h2 className="display text-[clamp(2.2rem,4.6vw,4rem)] font-black uppercase leading-[0.9]">
          Got a message you’re <span className="text-[hsl(var(--signal-on-ink))]">unsure</span>{' '}
          about?
        </h2>
        <p className="mt-4 max-w-md text-[15px] text-white/70">
          It takes a few seconds and no account. If you have already lost money, call 1930 right
          away.
        </p>
      </div>
      <a
        href="#hero-title"
        onClick={() => setTimeout(() => document.getElementById('scan-text')?.focus(), 500)}
        className="group/btn inline-flex h-12 shrink-0 items-center gap-2 relative rounded-[var(--radius)] bg-[hsl(var(--signal-on-ink))] px-7 font-semibold text-[#03140d] transition-[transform,filter] hover:brightness-110 duration-300 hover:-translate-y-0.5 active:scale-95"
      >
        Start a check
        <ArrowRight
          aria-hidden="true"
          className="h-4 w-4 transition-transform duration-300 group-hover/btn:translate-x-1"
        />
      </a>
    </Reveal>
  );
}

export function Home() {
  return (
    <div className="space-y-20 lg:space-y-28">
      <Hero />
      <HowItWorks />
      <Principles />
      <RecentInsights />
      <MoreTools />
      <FinalCta />
    </div>
  );
}
