import { useQuery } from '@tanstack/react-query';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ArrowRight,
  ArrowUpRight,
  Ban,
  Code2,
  FileSearch,
  Gauge,
  Layers,
  Lock,
  MessageSquareText,
  Puzzle,
  ScanEye,
  ShieldCheck,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CountUp, EASE, Reveal, Stagger, StaggerItem, WordReveal } from '@/components/motion';
import { LogoMark } from '@/components/layout/Logo';
import { Scanner } from '@/components/scanner/Scanner';
import { api } from '@/lib/api';
import { categoryLabel } from '@/lib/format';
import { cn } from '@/lib/utils';

/** Section intro: mono index + label, a headline, and an optional lede on the right. */
function SectionHeading({
  id,
  index,
  eyebrow,
  title,
  lede,
  onDark = false,
}: {
  id: string;
  index: string;
  eyebrow: string;
  title: ReactNode;
  lede?: ReactNode;
  onDark?: boolean;
}) {
  return (
    <Reveal className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)] lg:items-end lg:gap-16">
      <div>
        <p
          className={cn(
            'mb-4 flex items-center gap-3 font-mono text-[12px] uppercase tracking-[0.16em]',
            onDark ? 'text-white/60' : 'text-muted-foreground',
          )}
        >
          <span className={onDark ? 'text-[hsl(var(--signal-on-ink))]' : 'text-primary'}>
            {index}
          </span>
          <span className={cn('h-px w-8', onDark ? 'bg-white/30' : 'bg-border')} />
          {eyebrow}
        </p>
        <h2
          id={id}
          className="display text-[clamp(2.3rem,4.6vw,4.2rem)] font-extrabold leading-[1.02]"
        >
          {title}
        </h2>
      </div>
      {lede && (
        <p
          className={cn(
            'text-[16px] leading-relaxed',
            onDark ? 'text-white/70' : 'text-muted-foreground',
          )}
        >
          {lede}
        </p>
      )}
    </Reveal>
  );
}

/* ---------------------------------- Hero --------------------------------- */

const STATS = [
  { value: 45, decimals: 0, suffix: '', label: 'detection rules' },
  { value: 0.927, decimals: 3, suffix: '', label: 'fraud-model F1 (held-out test)' },
  { value: 24, decimals: 0, suffix: 'h', label: 'until reports are deleted' },
];

const INPUTS = ['SMS', 'WhatsApp', 'Links', 'Screenshots', 'QR codes', 'PDF', 'Word', 'Email'];

function Stats({ className }: { className?: string }) {
  return (
    <dl className={cn('grid grid-cols-3', className)}>
      {STATS.map((s, i) => (
        <div key={s.label} className={cn('pr-4', i > 0 && 'border-l border-border pl-5')}>
          <dt className="sr-only">{s.label}</dt>
          <dd className="display text-[clamp(1.9rem,2.6vw,2.6rem)] font-extrabold leading-none">
            <CountUp value={s.value} decimals={s.decimals} suffix={s.suffix} />
          </dd>
          <dd aria-hidden="true" className="mt-2 text-[12.5px] leading-snug text-muted-foreground">
            {s.label}
          </dd>
        </div>
      ))}
    </dl>
  );
}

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
      // Fills the first screen (viewport minus the 72px header): the next section stays below it.
      className="relative isolate -mt-6 flex flex-col pb-8 pt-6 sm:-mt-8 lg:min-h-[calc(100svh-72px)] lg:pb-10 lg:pt-10"
    >
      <div aria-hidden="true" className="dot-matrix absolute inset-0 -z-10" />

      <div className="grid flex-1 gap-x-14 gap-y-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] 2xl:gap-x-24">
        <div className="flex flex-col justify-between gap-10">
          <div>
            <motion.p
              {...rise(0)}
              className="inline-flex items-center gap-2.5 rounded-full border border-border bg-card py-1.5 pl-2 pr-4 text-[13px] text-muted-foreground"
            >
              <span className="rounded-full bg-primary px-2 py-0.5 font-mono text-[10.5px] font-semibold uppercase tracking-[0.1em] text-primary-foreground">
                Free
              </span>
              Open source · no login · no tracking
            </motion.p>
            <h1
              id="hero-title"
              className="display mt-8 text-[clamp(3.4rem,6.8vw,8.6rem)] font-extrabold leading-[0.95]"
            >
              <WordReveal
                text="Check Before You Trust."
                delay={0.1}
                wordClassName={(w) =>
                  w === 'Before' ? 'accent-word' : w === 'Trust.' ? 'scribble' : undefined
                }
              />
            </h1>
            <motion.p
              {...rise(0.45)}
              className="mt-7 max-w-xl text-[18px] leading-relaxed text-muted-foreground lg:text-[19.5px]"
            >
              Paste a message or link, or drop in a screenshot, QR code, PDF or email. Detecto
              explains what looks suspicious, why, and what to do next.
            </motion.p>
            <motion.ul
              {...rise(0.6)}
              aria-label="What you can check"
              className="mt-8 flex max-w-xl flex-wrap gap-x-1 gap-y-2 font-mono text-[12.5px] text-muted-foreground"
            >
              {INPUTS.map((t, i) => (
                <li key={t} className="flex items-center gap-1">
                  {i > 0 && <span className="px-1 text-primary">/</span>}
                  <span className="transition-colors hover:text-foreground">{t}</span>
                </li>
              ))}
            </motion.ul>
          </div>
          <motion.div {...rise(0.75)} className="hidden lg:block">
            <Stats className="max-w-xl border-t border-border pt-6" />
          </motion.div>
        </div>

        <motion.div
          initial={reduce ? false : { opacity: 0, y: 28 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1, delay: 0.2, ease: EASE }}
          className="flex min-h-[480px] flex-col"
        >
          <div className="viewfinder flex min-h-0 flex-1 flex-col">
            <span aria-hidden="true" className="vf vf-tl" />
            <span aria-hidden="true" className="vf vf-tr" />
            <span aria-hidden="true" className="vf vf-bl" />
            <span aria-hidden="true" className="vf vf-br" />
            <Scanner size="hero" />
          </div>
          <p className="mt-5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted-foreground">
            <Lock aria-hidden="true" className="h-3.5 w-3.5 text-primary" />
            Uploads are deleted after analysis, personal details are masked, and reports expire
            after 24 hours.
            <Link to="/privacy" className="link-underline text-foreground">
              Privacy notice
            </Link>
          </p>
        </motion.div>
      </div>

      <Stats className="mt-10 border-t border-border pt-6 lg:hidden" />

      <motion.a
        href="#how"
        initial={reduce ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1.4, duration: 0.6 }}
        className="group mx-auto mt-10 hidden items-center gap-2 font-mono text-[11.5px] uppercase tracking-[0.18em] text-muted-foreground transition-colors hover:text-foreground lg:flex"
      >
        Scroll · How it works
        <ArrowRight
          aria-hidden="true"
          className="h-3.5 w-3.5 rotate-90 transition-transform duration-300 group-hover:translate-y-1"
        />
      </motion.a>
    </section>
  );
}

/* ------------------------------ How it works ------------------------------ */

const STEPS: { title: string; body: string; Icon: LucideIcon }[] = [
  {
    title: 'Recognise',
    Icon: FileSearch,
    body: 'Each input is identified by its file signature, never its extension. A renamed program is rejected.',
  },
  {
    title: 'Extract',
    Icon: Layers,
    body: 'Text, OCR, QR codes, links, document structure and email headers — parsed in isolation with limits.',
  },
  {
    title: 'Detect',
    Icon: ScanEye,
    body: 'Transparent rules, a trained text model, URL and domain checks, and threat-intelligence feeds.',
  },
  {
    title: 'Fuse',
    Icon: Gauge,
    body: 'Signals combine into a 0–100 risk score. Hard evidence, like a phishing-feed listing, sets a minimum.',
  },
  {
    title: 'Explain',
    Icon: MessageSquareText,
    body: 'Findings, the evidence behind each, highlighted text, limitations and concrete next steps.',
  },
];

function HowItWorks() {
  const reduce = useReducedMotion();
  return (
    <section id="how" aria-labelledby="how-title" className="band scroll-mt-20 py-20 lg:py-28">
      <SectionHeading
        id="how-title"
        index="01"
        eyebrow="How it works"
        onDark
        title={
          <>
            Five stages. <span className="text-[hsl(var(--signal-on-ink))]">Zero</span> black boxes.
          </>
        }
        lede="Every scan runs the same pipeline, and each stage is reported live while you wait. The progress you see is the engine’s own."
      />
      <div className="relative mt-14">
        {/* Pipeline rail: fills in as the section scrolls into view */}
        <div
          aria-hidden="true"
          className="absolute left-0 right-0 top-[22px] hidden h-px bg-white/15 lg:block"
        >
          <motion.div
            className="h-full origin-left bg-[hsl(var(--signal-on-ink))]"
            initial={reduce ? false : { scaleX: 0 }}
            whileInView={{ scaleX: 1 }}
            viewport={{ once: true, margin: '-20%' }}
            transition={{ duration: 1.6, ease: EASE }}
          />
        </div>
        <Stagger as="ol" className="grid gap-10 sm:grid-cols-2 lg:grid-cols-5 lg:gap-8">
          {STEPS.map(({ title, body, Icon }, i) => (
            <StaggerItem as="li" key={title} className="group relative">
              <span className="relative grid h-11 w-11 place-items-center rounded-full border border-white/20 bg-deep text-[hsl(var(--signal-on-ink))] transition-colors duration-500 group-hover:border-[hsl(var(--signal-on-ink))] group-hover:bg-[hsl(var(--signal-on-ink))] group-hover:text-deep">
                <Icon aria-hidden="true" className="h-5 w-5" />
              </span>
              <p className="mt-6 font-mono text-[12px] text-white/50">
                {String(i + 1).padStart(2, '0')}
              </p>
              <h3 className="mt-1 text-[1.45rem] font-bold">{title}</h3>
              <p className="mt-2.5 text-[14.5px] leading-relaxed text-white/65">{body}</p>
            </StaggerItem>
          ))}
        </Stagger>
      </div>
    </section>
  );
}

/* ------------------------------- Principles ------------------------------- */

function Feature({
  className,
  index,
  Icon,
  title,
  children,
  visual,
}: {
  className?: string;
  index: string;
  Icon: LucideIcon;
  title: string;
  children: ReactNode;
  visual?: ReactNode;
}) {
  return (
    <StaggerItem className={cn('surface surface-hover group flex flex-col p-7', className)}>
      <div className="flex items-start justify-between">
        <span className="grid h-11 w-11 place-items-center rounded-lg bg-primary text-primary-foreground transition-transform duration-500 ease-out-expo group-hover:-rotate-6 group-hover:scale-110">
          <Icon aria-hidden="true" className="h-5 w-5" />
        </span>
        <span className="font-mono text-[12px] text-muted-foreground">{index}</span>
      </div>
      <h3 className="mt-6 text-[1.4rem] font-bold leading-tight">{title}</h3>
      <p className="mt-2.5 max-w-lg text-[15px] leading-relaxed text-muted-foreground">
        {children}
      </p>
      {visual && <div className="mt-auto pt-7">{visual}</div>}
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
    <figure className="rounded-lg border border-border bg-background p-5">
      <figcaption className="mb-3 flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
        <span>Illustration</span>
        <span className="text-destructive">3 signals</span>
      </figcaption>
      <p className="text-[15px] leading-[27px]">
        {parts.map(([t, hot], i) =>
          hot ? (
            <motion.mark
              key={i}
              className="rounded-[3px] bg-no-repeat px-0.5 text-foreground"
              style={{
                backgroundImage:
                  'linear-gradient(hsl(var(--destructive) / 0.25), hsl(var(--destructive) / 0.25))',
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
      <div className="mt-4 flex flex-wrap gap-1.5">
        {['Urgency', 'OTP request', 'Account threat'].map((l) => (
          <span
            key={l}
            className="rounded-full border border-destructive/40 px-2.5 py-0.5 text-[12px] text-destructive"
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
    ['Fraud probability', 'calibrated, short messages only'],
    ['External evidence', 'independent sources'],
  ];
  return (
    <table className="w-full text-left text-[13.5px]">
      <tbody>
        {q.map(([a, b]) => (
          <tr key={a} className="border-t border-border">
            <th scope="row" className="py-2.5 pr-3 font-medium">
              {a}
            </th>
            <td className="py-2.5 text-right font-mono text-[12px] text-muted-foreground">{b}</td>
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
        index="02"
        eyebrow="Principles"
        title={
          <>
            Explains the <span className="accent-word">why</span>, not just the verdict.
          </>
        }
        lede="Externally verified findings are always kept apart from model predictions, so you know how much to trust each one."
      />
      <Stagger className="mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-6">
        <Feature
          className="lg:col-span-4"
          index="A"
          Icon={ScanEye}
          title="Every finding, highlighted"
          visual={<HighlightDemo />}
        >
          Rule matches and the text model’s most influential words are highlighted in the message,
          each linked to the evidence that produced it.
        </Feature>
        <Feature
          className="lg:col-span-2"
          index="B"
          Icon={Gauge}
          title="Four numbers, never blended"
          visual={<QuantityTable />}
        >
          A risk score is not a probability. Each quantity is shown on its own.
        </Feature>
        <Feature className="lg:col-span-2" index="C" Icon={Ban} title="Never “safe” without proof">
          Unreadable, unsupported or failed inputs are reported as “could not analyze” — never as
          safe.
        </Feature>
        <Feature className="lg:col-span-2" index="D" Icon={ShieldCheck} title="Hard evidence first">
          Phishing-feed listings are matched locally and set a minimum risk. Links are fetched only
          through a guard that blocks private and cloud-metadata addresses.
        </Feature>
        <Feature className="lg:col-span-2" index="E" Icon={Lock} title="Private by design">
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
        index="03"
        eyebrow="This week"
        title="What this instance is seeing"
        lede="Real counts of detected scam categories over the last 7 days. No content is stored."
      />
      <Reveal className="surface mt-10 grid gap-x-12 gap-y-1 p-6 lg:grid-cols-2">
        {top.map(([cat, n], i) => (
          <div
            key={cat}
            className="border-t border-border py-3.5 first:border-t-0 lg:[&:nth-child(2)]:border-t-0"
          >
            <div className="flex items-baseline justify-between gap-3 text-[14.5px]">
              <span className="font-medium">{categoryLabel(cat)}</span>
              <span className="font-mono tabular-nums text-muted-foreground">{n}</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-secondary">
              <motion.div
                className={cn('h-full rounded-full', i === 0 ? 'bg-primary' : 'bg-foreground/50')}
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
    <section aria-labelledby="more-title">
      <SectionHeading
        id="more-title"
        index="04"
        eyebrow="Beyond the scanner"
        title="More ways to stay safe"
      />
      <Stagger className="mt-10 grid gap-4 md:grid-cols-3">
        {MORE.map(({ to, Icon, title, body }) => (
          <StaggerItem key={to}>
            <Link
              to={to}
              className="surface surface-hover group flex h-full flex-col p-7 hover:-translate-y-1"
            >
              <span className="flex items-center justify-between">
                <span className="grid h-11 w-11 place-items-center rounded-lg border border-border bg-accent text-primary transition-colors duration-500 group-hover:bg-primary group-hover:text-primary-foreground">
                  <Icon aria-hidden="true" className="h-5 w-5" />
                </span>
                <ArrowUpRight
                  aria-hidden="true"
                  className="h-5 w-5 text-muted-foreground transition-all duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-primary"
                />
              </span>
              <span className="mt-8 text-[1.3rem] font-bold tracking-[-0.02em]">{title}</span>
              <span className="mt-2 text-[14.5px] leading-relaxed text-muted-foreground">
                {body}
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
    <section aria-labelledby="cta-title" className="band py-20 lg:py-24">
      <Reveal className="flex flex-col gap-10 lg:flex-row lg:items-center lg:justify-between">
        <div className="max-w-3xl">
          <p className="mb-5 flex items-center gap-2 font-mono text-[12px] uppercase tracking-[0.16em] text-white/60">
            <Sparkles aria-hidden="true" className="h-3.5 w-3.5 text-[hsl(var(--signal-on-ink))]" />
            Takes seconds · no account
          </p>
          <h2
            id="cta-title"
            className="display text-[clamp(2.4rem,5vw,4.6rem)] font-extrabold leading-[1.02]"
          >
            Got a message you’re <span className="text-[hsl(var(--signal-on-ink))]">unsure</span>{' '}
            about?
          </h2>
          <p className="mt-5 max-w-lg text-[16px] text-white/70">
            Check it before you reply, pay or click. If you have already lost money, call 1930 right
            away.
          </p>
          <a
            href="#hero-title"
            onClick={() => setTimeout(() => document.getElementById('scan-text')?.focus(), 500)}
            className="group/btn mt-8 inline-flex h-12 items-center gap-2 rounded-[var(--radius)] bg-[hsl(var(--signal-on-ink))] px-7 font-semibold text-[#03140d] transition-[transform,filter] duration-300 hover:-translate-y-0.5 hover:brightness-110 active:scale-95"
          >
            Start a check
            <ArrowRight
              aria-hidden="true"
              className="h-4 w-4 transition-transform duration-300 group-hover/btn:translate-x-1"
            />
          </a>
        </div>
        <div aria-hidden="true" className="group hidden shrink-0 lg:block">
          <LogoMark idle className="h-56 w-56 text-white xl:h-64 xl:w-64" />
        </div>
      </Reveal>
    </section>
  );
}

export function Home() {
  return (
    <div className="space-y-24 lg:space-y-32">
      <Hero />
      <HowItWorks />
      <Principles />
      <RecentInsights />
      <MoreTools />
      <FinalCta />
    </div>
  );
}
