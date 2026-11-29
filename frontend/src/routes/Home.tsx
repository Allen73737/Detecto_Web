import { useQuery } from '@tanstack/react-query';
import { motion, useReducedMotion, useScroll, useSpring } from 'framer-motion';
import {
  ArrowRight,
  ArrowUpRight,
  Ban,
  Binary,
  Code2,
  Eye,
  FileSearch,
  Fingerprint,
  Gauge,
  Layers,
  Lock,
  Puzzle,
  Radar,
  ScanLine,
  ShieldCheck,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react';
import { useRef, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CountUp, EASE, Reveal, Stagger, StaggerItem, Tilt, WordReveal } from '@/components/motion';
import { Scanner } from '@/components/scanner/Scanner';
import { buttonVariants } from '@/components/ui/button';
import { api } from '@/lib/api';
import { CATEGORY_LABEL, categoryLabel } from '@/lib/format';
import { cn } from '@/lib/utils';

function SectionIntro({
  eyebrow,
  title,
  children,
  className,
}: {
  eyebrow: string;
  title: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <Reveal className={cn('max-w-2xl', className)}>
      <p className="eyebrow mb-4">
        <span className="h-px w-6 bg-primary" />
        {eyebrow}
      </p>
      <h2 className="text-[clamp(2rem,4.2vw,3.4rem)] font-semibold leading-[1.02] tracking-tightest">
        {title}
      </h2>
      {children && (
        <p className="mt-4 text-base leading-relaxed text-muted-foreground">{children}</p>
      )}
    </Reveal>
  );
}

/* ---------------------------------- Hero --------------------------------- */

const STATS = [
  { value: 28, decimals: 0, suffix: '', label: 'transparent detection rules' },
  { value: 0.951, decimals: 3, suffix: '', label: 'text-model F1 on the UCI SMS test set' },
  { value: 24, decimals: 0, suffix: 'h', label: 'until every report is deleted' },
  { value: 8, decimals: 0, suffix: '', label: 'input types, recognised automatically' },
];

function Hero() {
  const reduce = useReducedMotion();
  const rise = (d: number) => ({
    initial: reduce ? false : { opacity: 0, y: 20, filter: 'blur(8px)' },
    animate: { opacity: 1, y: 0, filter: 'blur(0px)' },
    transition: { duration: 0.9, delay: d, ease: EASE },
  });
  return (
    <section
      aria-labelledby="hero-title"
      className="grid items-start gap-14 pt-4 lg:grid-cols-[1.08fr_1fr] lg:gap-16 xl:pt-10"
    >
      <div className="lg:sticky lg:top-28">
        <motion.div {...rise(0)}>
          <Link
            to="/about"
            className="group inline-flex items-center gap-2 rounded-full border bg-card/60 py-1 pl-1 pr-3 text-[12.5px] text-muted-foreground backdrop-blur transition-colors hover:border-primary/40 hover:text-foreground"
          >
            <span className="rounded-full bg-primary/15 px-2 py-0.5 font-medium text-primary">
              Free & open source
            </span>
            Explainable scam analysis
            <ArrowRight
              aria-hidden="true"
              className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-0.5"
            />
          </Link>
        </motion.div>

        <h1
          id="hero-title"
          className="mt-7 text-[clamp(3.1rem,7.4vw,6.6rem)] font-semibold leading-[0.94] tracking-tightest"
        >
          <WordReveal
            text="Check Before You Trust."
            delay={0.1}
            wordClassName={(w) =>
              w === 'Before'
                ? 'pr-[0.06em] font-serif font-normal italic tracking-[-0.02em] text-gradient'
                : undefined
            }
          />
        </h1>

        <motion.p
          {...rise(0.45)}
          className="mt-7 max-w-xl text-[17px] leading-relaxed text-muted-foreground sm:text-lg"
        >
          Paste a message or link, or drop in a screenshot, QR code, PDF, document or email. Detecto
          works out what it is and explains what looks suspicious, why, and what to do next.
        </motion.p>

        <motion.div {...rise(0.55)} className="mt-8 flex flex-wrap items-center gap-3">
          <a href="#how" className={buttonVariants({ variant: 'outline', size: 'lg' })}>
            See how it works
          </a>
          <Link
            to="/developers"
            className={cn(buttonVariants({ variant: 'ghost', size: 'lg' }), 'group')}
          >
            Developer API
            <ArrowUpRight
              aria-hidden="true"
              className="transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
            />
          </Link>
        </motion.div>

        <motion.dl
          {...rise(0.7)}
          className="mt-14 grid max-w-xl grid-cols-2 gap-x-8 gap-y-7 border-t pt-8"
        >
          {STATS.map((s) => (
            <div key={s.label} className="group">
              <dt className="sr-only">{s.label}</dt>
              <dd className="text-[2.1rem] font-semibold leading-none tracking-tight transition-colors duration-300 group-hover:text-primary">
                <CountUp value={s.value} decimals={s.decimals} suffix={s.suffix} />
              </dd>
              <dd
                aria-hidden="true"
                className="mt-2 text-[13px] leading-snug text-muted-foreground"
              >
                {s.label}
              </dd>
            </div>
          ))}
        </motion.dl>
      </div>

      <motion.div
        initial={reduce ? false : { opacity: 0, y: 40, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 1.1, delay: 0.3, ease: EASE }}
        className="relative"
      >
        <div
          aria-hidden="true"
          className="absolute -inset-10 -z-10 rounded-[48px] bg-gradient-to-br from-primary/25 via-cyan/10 to-iris/20 opacity-70 blur-3xl"
        />
        <Scanner />
        <div className="mt-5 flex items-start gap-2.5 px-2 text-[13px] leading-relaxed text-muted-foreground">
          <Lock aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          <span>
            No login. Uploads are deleted right after analysis and reports expire after 24 hours.
            Personal details are masked before storage. Any external lookup is listed in your
            report.{' '}
            <Link to="/privacy" className="link-underline text-foreground">
              Privacy notice
            </Link>
          </span>
        </div>
      </motion.div>
    </section>
  );
}

/* --------------------------------- Marquee -------------------------------- */

function CategoryMarquee() {
  const cats = Object.entries(CATEGORY_LABEL).filter(([k]) => k !== 'unknown');
  const row = [...cats, ...cats];
  return (
    <section aria-label="Scam categories Detecto can classify" className="relative mt-28">
      <p className="eyebrow mb-6">
        <span className="h-px w-6 bg-primary" />
        {cats.length} scam categories it can name
      </p>
      <div className="mask-fade-x relative -mx-5 overflow-hidden sm:-mx-6 lg:-mx-10">
        <ul className="flex w-max animate-marquee gap-3 py-2 hover:[animation-play-state:paused]">
          {row.map(([k, label], i) => (
            <li
              key={`${k}-${i}`}
              aria-hidden={i >= cats.length}
              className="group flex shrink-0 items-center gap-2 rounded-full border bg-card/60 px-4 py-2 text-sm text-muted-foreground backdrop-blur transition-all duration-300 hover:-translate-y-0.5 hover:border-primary/50 hover:text-foreground"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-primary/60 transition-all duration-300 group-hover:scale-150 group-hover:bg-primary" />
              {label}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ------------------------------ How it works ------------------------------ */

const STEPS: { title: string; body: string; Icon: LucideIcon; tag: string }[] = [
  {
    title: 'Recognise',
    body: 'Each input is identified by its file signature (magic bytes), never by its extension. A renamed program is rejected.',
    Icon: Fingerprint,
    tag: 'magic bytes',
  },
  {
    title: 'Extract',
    body: 'Text, OCR for screenshots, QR decoding, links, PDF and Word structure, email headers — parsed in an isolated worker with size and time limits.',
    Icon: ScanLine,
    tag: 'isolated parsing',
  },
  {
    title: 'Detect',
    body: 'Transparent rules, a trained text classifier, URL and domain checks behind an SSRF guard, and threat-intelligence feeds.',
    Icon: Radar,
    tag: 'rules · model · intel',
  },
  {
    title: 'Fuse',
    body: 'Signals combine into a heuristic 0–100 risk score. Hard evidence such as a phishing-feed listing sets a minimum.',
    Icon: Layers,
    tag: 'noisy-OR fusion',
  },
  {
    title: 'Explain',
    body: 'A report with findings, the evidence behind each one, highlighted text, limitations and concrete next steps.',
    Icon: FileSearch,
    tag: 'evidence-first',
  },
];

function HowItWorks() {
  const ref = useRef<HTMLOListElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 70%', 'end 60%'] });
  const scaleY = useSpring(scrollYProgress, { stiffness: 120, damping: 30 });
  return (
    <section
      id="how"
      aria-labelledby="how-title"
      className="mt-36 grid gap-14 lg:grid-cols-[0.9fr_1.1fr]"
    >
      <div className="lg:sticky lg:top-32 lg:self-start">
        <SectionIntro
          eyebrow="How it works"
          title={
            <span id="how-title">
              Five stages.{' '}
              <span className="font-serif font-normal italic text-muted-foreground">Zero</span>{' '}
              black boxes.
            </span>
          }
        >
          Every scan moves through the same pipeline, and every stage is reported live while you
          wait. Nothing is simulated: the progress you see is the engine’s own.
        </SectionIntro>
      </div>
      <ol ref={ref} className="relative space-y-4 pl-10">
        <span aria-hidden="true" className="absolute bottom-6 left-[15px] top-6 w-px bg-border">
          <motion.span
            style={{ scaleY }}
            className="absolute inset-0 origin-top bg-gradient-to-b from-primary via-cyan to-iris"
          />
        </span>
        {STEPS.map((s, i) => (
          <Reveal as="li" key={s.title} delay={i * 0.05} className="relative">
            <span
              aria-hidden="true"
              className="absolute -left-10 top-6 grid h-8 w-8 place-items-center rounded-full border bg-background font-mono text-xs text-primary"
            >
              {String(i + 1).padStart(2, '0')}
            </span>
            <Tilt
              max={3}
              className="spotlight group rounded-2xl border bg-card/60 p-6 backdrop-blur transition-colors duration-500 hover:border-primary/30"
            >
              <div className="flex items-start gap-4">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border bg-background/70 text-primary transition-all duration-500 ease-spring group-hover:scale-110 group-hover:rotate-[-6deg]">
                  <s.Icon aria-hidden="true" className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-3">
                    <h3 className="text-xl font-semibold tracking-tight">{s.title}</h3>
                    <span className="rounded-full border px-2 py-0.5 font-mono text-[10.5px] uppercase tracking-wider text-muted-foreground">
                      {s.tag}
                    </span>
                  </div>
                  <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{s.body}</p>
                </div>
              </div>
            </Tilt>
          </Reveal>
        ))}
      </ol>
    </section>
  );
}

/* ---------------------------------- Bento --------------------------------- */

function Tile({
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
    <StaggerItem className={cn('min-h-[260px]', className)}>
      <Tilt
        max={2.5}
        className="spotlight group flex h-full flex-col overflow-hidden rounded-3xl border bg-card/60 p-7 backdrop-blur transition-[border-color,box-shadow] duration-500 hover:border-primary/30 hover:shadow-lift"
      >
        <span className="grid h-10 w-10 place-items-center rounded-xl border bg-background/70 text-primary transition-transform duration-500 ease-spring group-hover:-rotate-6 group-hover:scale-110">
          <Icon aria-hidden="true" className="h-[18px] w-[18px]" />
        </span>
        <h3 className="mt-5 text-xl font-semibold tracking-tight">{title}</h3>
        <p className="mt-2 max-w-md text-[14.5px] leading-relaxed text-muted-foreground">
          {children}
        </p>
        {visual && <div className="mt-auto pt-6">{visual}</div>}
      </Tilt>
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
    <div className="relative rounded-2xl border bg-background/60 p-4 font-mono text-[13px] leading-relaxed">
      <span className="absolute right-3 top-3 rounded-full border px-2 py-0.5 font-sans text-[10px] uppercase tracking-wider text-muted-foreground">
        Illustration
      </span>
      <p className="pr-20">
        {parts.map(([t, hot], i) =>
          hot ? (
            <motion.mark
              key={i}
              className="rounded bg-transparent px-0.5 text-foreground"
              initial={{ backgroundColor: 'hsl(var(--destructive) / 0)' }}
              whileInView={{ backgroundColor: 'hsl(var(--destructive) / 0.28)' }}
              viewport={{ once: true }}
              transition={{ delay: 0.4 + k++ * 0.35, duration: 0.5 }}
            >
              {t}
            </motion.mark>
          ) : (
            <span key={i}>{t}</span>
          ),
        )}
      </p>
      <div className="mt-3 flex flex-wrap gap-2 font-sans text-[11px]">
        {['Urgency', 'OTP request', 'Account threat'].map((l, i) => (
          <motion.span
            key={l}
            initial={{ opacity: 0, y: 6 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: 1.4 + i * 0.12 }}
            className="rounded-full border border-destructive/40 px-2 py-0.5 text-destructive"
          >
            {l}
          </motion.span>
        ))}
      </div>
    </div>
  );
}

function QuantityChips() {
  const q = [
    ['Risk score', '0–100 heuristic'],
    ['Model confidence', 'classifier certainty'],
    ['Fraud probability', 'empty until calibrated'],
    ['External evidence', 'independent sources'],
  ];
  return (
    <ul className="grid grid-cols-2 gap-2">
      {q.map(([a, b]) => (
        <li
          key={a}
          className="rounded-xl border bg-background/60 p-3 transition-all duration-300 hover:-translate-y-0.5 hover:border-primary/40"
        >
          <p className="text-[12.5px] font-medium">{a}</p>
          <p className="text-[11px] text-muted-foreground">{b}</p>
        </li>
      ))}
    </ul>
  );
}

function CodeSnippet() {
  return (
    <pre className="overflow-x-auto rounded-2xl border bg-background/70 p-4 font-mono text-[12px] leading-relaxed">
      <code>
        <span className="text-iris">from</span> detecto <span className="text-iris">import</span>{' '}
        Detecto{'\n\n'}
        <span className="text-iris">with</span> Detecto(api_key=
        <span className="text-primary">"dk_…"</span>) <span className="text-iris">as</span> d:{'\n'}
        {'    '}report = d.analyze_text(<span className="text-primary">"Share the OTP…"</span>)
        {'\n'}
        {'    '}
        <span className="text-cyan">print</span>(report[
        <span className="text-primary">"verdict"</span>], report[
        <span className="text-primary">"riskScore"</span>])
      </code>
    </pre>
  );
}

function Bento() {
  return (
    <section aria-labelledby="why-title" className="mt-36">
      <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <SectionIntro
          eyebrow="Built on evidence"
          title={
            <span id="why-title">
              Explains the <span className="font-serif font-normal italic text-gradient">why</span>,
              not just the verdict.
            </span>
          }
        />
        <Reveal delay={0.1} className="max-w-sm text-[15px] leading-relaxed text-muted-foreground">
          Findings that are externally verified are always kept apart from findings that are model
          predictions — so you know exactly how much to trust each one.
        </Reveal>
      </div>
      <Stagger className="mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-6">
        <Tile
          className="lg:col-span-4"
          Icon={Eye}
          title="Every finding, highlighted"
          visual={<HighlightDemo />}
        >
          Rule matches and the text model’s most influential words are highlighted right in the
          message, each linked to the evidence that produced it.
        </Tile>
        <Tile
          className="lg:col-span-2"
          Icon={Gauge}
          title="Four numbers, never blended"
          visual={<QuantityChips />}
        >
          A risk score is not a probability. Detecto shows each quantity separately and leaves fraud
          probability empty rather than guess.
        </Tile>
        <Tile className="lg:col-span-2" Icon={Ban} title="Never “safe” without proof">
          Unreadable, unsupported or failed inputs are reported as “could not analyze” — never as
          safe.
        </Tile>
        <Tile className="lg:col-span-2" Icon={ShieldCheck} title="Hard evidence first">
          Listings in phishing feeds are matched locally and set a minimum risk. Links are fetched
          only through an SSRF guard that blocks private and cloud-metadata addresses.
        </Tile>
        <Tile className="lg:col-span-2" Icon={Lock} title="Private by design">
          Uploads are deleted right after analysis, personal details are masked before storage, and
          submitted content never appears in logs.
        </Tile>
        <Tile
          className="lg:col-span-3"
          Icon={Code2}
          title="Free developer API"
          visual={<CodeSnippet />}
        >
          The same engine behind scoped API keys with fair-use limits, plus Python and JavaScript
          SDKs and signed webhooks.
        </Tile>
        <Tile
          className="lg:col-span-3"
          Icon={Puzzle}
          title="Detecto Guard extension"
          visual={
            <div className="flex items-center gap-3 rounded-2xl border bg-background/60 p-4">
              <Binary aria-hidden="true" className="h-5 w-5 text-primary" />
              <p className="text-[13px] text-muted-foreground">
                Right-click any link or selected text to check it. Minimal permissions, no content
                scripts.
              </p>
            </div>
          }
        >
          A Manifest V3 browser extension that sends what you choose — and nothing else — to your
          Detecto instance.
        </Tile>
      </Stagger>
    </section>
  );
}

/* -------------------------------- Insights -------------------------------- */

function RecentInsights() {
  const { data, isError } = useQuery({
    queryKey: ['intel-overview'],
    queryFn: api.intelOverview,
    retry: 0,
  });
  const totals: Record<string, number> = {};
  for (const day of data?.trends.slice(-7) ?? [])
    for (const [cat, n] of Object.entries(day.categories))
      if (cat !== 'unknown') totals[cat] = (totals[cat] ?? 0) + n;
  const top = Object.entries(totals)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);
  const max = Math.max(1, ...top.map(([, n]) => n));
  return (
    <section aria-labelledby="insights" className="mt-36 grid gap-10 lg:grid-cols-[0.9fr_1.1fr]">
      <Reveal>
        <h2 id="insights" className="eyebrow mb-4">
          <TrendingUp aria-hidden="true" className="h-3.5 w-3.5 text-primary" />
          Recent threat insights
        </h2>
        <p className="text-[clamp(1.8rem,3.4vw,2.8rem)] font-semibold leading-[1.05] tracking-tightest">
          What this instance is seeing{' '}
          <span className="font-serif font-normal italic text-muted-foreground">this week.</span>
        </p>
        <Link
          to="/intelligence"
          className={cn(buttonVariants({ variant: 'outline' }), 'group mt-6')}
        >
          Open Intelligence
          <ArrowRight aria-hidden="true" className="group-hover/btn:translate-x-1" />
        </Link>
      </Reveal>
      <Reveal delay={0.1} className="rounded-3xl border bg-card/60 p-6 backdrop-blur">
        {isError || !top.length ? (
          <p className="text-sm leading-relaxed text-muted-foreground">
            No insights yet. This strip shows the most common scam categories detected on this
            Detecto instance over the last 7 days (real counts, no content stored).
          </p>
        ) : (
          <ul className="space-y-4">
            {top.map(([cat, n], i) => (
              <li key={cat}>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="font-medium">{categoryLabel(cat)}</span>
                  <span className="font-mono text-xs text-muted-foreground">
                    {n} scan{n === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-secondary">
                  <motion.div
                    className="h-full rounded-full bg-gradient-to-r from-primary to-cyan"
                    initial={{ width: 0 }}
                    whileInView={{ width: `${(n / max) * 100}%` }}
                    viewport={{ once: true }}
                    transition={{ duration: 1.1, delay: i * 0.1, ease: EASE }}
                  />
                </div>
              </li>
            ))}
            <li className="pt-2 text-xs text-muted-foreground">
              Real counts from this instance, last 7 days. No content is stored.
            </li>
          </ul>
        )}
      </Reveal>
    </section>
  );
}

/* ----------------------------------- CTA ---------------------------------- */

function FinalCta() {
  return (
    <Reveal className="relative mt-36 overflow-hidden rounded-[36px] border bg-card/60 p-8 sm:p-14">
      <div aria-hidden="true" className="bg-grid mask-radial absolute inset-0 opacity-60" />
      <div
        aria-hidden="true"
        className="absolute -right-20 -top-20 h-80 w-80 animate-aurora rounded-full bg-primary/25 blur-[90px]"
      />
      <div
        aria-hidden="true"
        className="absolute -bottom-24 right-40 h-72 w-72 animate-aurora rounded-full bg-iris/20 blur-[90px] [animation-delay:-9s]"
      />
      <div className="relative grid items-end gap-8 lg:grid-cols-[1.4fr_1fr]">
        <h2 className="text-[clamp(2.2rem,5vw,4.4rem)] font-semibold leading-[0.98] tracking-tightest">
          Got a message you’re{' '}
          <span className="font-serif font-normal italic text-gradient">unsure</span> about?
        </h2>
        <div className="space-y-4 lg:justify-self-end">
          <p className="max-w-sm text-[15px] text-muted-foreground">
            It takes a few seconds and no account. If you have already lost money, call 1930 right
            away.
          </p>
          <a
            href="#hero-title"
            onClick={() => setTimeout(() => document.getElementById('scan-text')?.focus(), 500)}
            className={cn(buttonVariants({ size: 'xl' }), 'group')}
          >
            Start a check
            <ArrowRight aria-hidden="true" className="group-hover/btn:translate-x-1" />
          </a>
        </div>
      </div>
    </Reveal>
  );
}

export function Home() {
  return (
    <>
      <Hero />
      <CategoryMarquee />
      <HowItWorks />
      <Bento />
      <RecentInsights />
      <FinalCta />
    </>
  );
}
