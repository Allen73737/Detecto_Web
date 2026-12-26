import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  ArrowUpDown,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  Gauge,
  Globe2,
  Percent,
  Search,
  Send,
  Sigma,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Stagger, StaggerItem } from '@/components/motion';
import { Badge, Card, CardContent, CardHeader, CardTitle, Input } from '@/components/ui/primitives';
import { Button, buttonVariants } from '@/components/ui/button';
import { reportPdfUrl } from '@/lib/api';
import { categoryLabel, EVIDENCE_KIND_LABEL, formatDate } from '@/lib/format';
import type { Report } from '@/lib/types';
import { Stamp } from '@/components/ui/Stamp';
import { cn } from '@/lib/utils';
import { SeverityBadge, SEVERITY_TONE, VERDICT_TONE } from './severity';

export function VerdictBanner({ report }: { report: Report }) {
  const tone = VERDICT_TONE[report.verdict] ?? VERDICT_TONE.inconclusive!;
  return (
    <div
      role="status"
      style={{ ['--tone' as string]: tone.stroke }}
      className={cn('relative border-l-[6px] py-1 pl-5', tone.className)}
    >
      <Stamp rotate={-4} delay={0.25} className="text-[clamp(1.3rem,2.6vw,1.9rem)]">
        <tone.Icon aria-hidden="true" className="h-[0.9em] w-[0.9em]" />
        {tone.label}
      </Stamp>
      <p className="mt-4 text-[15px] text-foreground/90">
        {report.verdict === 'inconclusive'
          ? 'Detecto could not analyse this reliably. This is not a sign that it is safe.'
          : report.verdict === 'low'
            ? 'No strong scam indicators were found. This is not a guarantee of safety.'
            : `Most likely: ${categoryLabel(report.category.primary)}`}
      </p>
    </div>
  );
}

/** The four quantities, kept visibly separate. */
export function QuantitiesPanel({ report }: { report: Report }) {
  const items = [
    {
      label: 'Risk score',
      Icon: Gauge,
      value: report.riskScore === null ? 'n/a' : `${Math.round(report.riskScore)} / 100`,
      help: 'Heuristic severity from combining all checks. A 90 is NOT a 90% chance of fraud.',
    },
    {
      label: 'Model confidence',
      Icon: Activity,
      value:
        report.modelConfidence === null ? 'n/a' : `${Math.round(report.modelConfidence * 100)}%`,
      help: 'How sure the text model is of its own answer, whichever way it leans. Not the same as fraud likelihood.',
    },
    {
      label: 'Fraud probability',
      Icon: Percent,
      value:
        report.fraudProbability === null
          ? 'Not available'
          : `${Math.round(report.fraudProbability * 100)}%`,
      help:
        report.fraudProbability === null
          ? 'Only calculated for short messages in a supported script. Links, images without text and long documents do not get one.'
          : 'Calibrated estimate from the wording alone: of similar messages, about this share were fraud. It does not include links or files.',
    },
    {
      label: 'External evidence',
      Icon: Globe2,
      value: report.externalEvidenceStrength,
      help: 'Strength of independent evidence, e.g. listings in threat-intelligence feeds.',
    },
  ];
  return (
    <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {items.map((i, k) => (
        <motion.div
          key={i.label}
          initial={{ opacity: 0, y: 14 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ delay: k * 0.07, duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
          whileHover={{ y: -3 }}
          className="group rounded-lg border bg-background p-4 transition-colors duration-300 hover:border-primary/40"
        >
          <dt className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
            <i.Icon
              aria-hidden="true"
              className="h-3.5 w-3.5 text-primary transition-transform duration-500 group-hover:rotate-12"
            />
            {i.label}
          </dt>
          <dd className="mt-3 text-2xl font-semibold capitalize tracking-tight">{i.value}</dd>
          <dd className="mt-2 text-xs leading-relaxed text-muted-foreground">{i.help}</dd>
        </motion.div>
      ))}
    </dl>
  );
}

export function FindingsList({
  report,
  onSelectEvidence,
}: {
  report: Report;
  onSelectEvidence?: (evidenceId: string) => void;
}) {
  if (!report.findings.length)
    return <p className="text-sm text-muted-foreground">No warning signs were recorded.</p>;
  return (
    <Stagger as="ul" className="space-y-3">
      {report.findings.map((f) => {
        const t = SEVERITY_TONE[f.severity] ?? SEVERITY_TONE.info!;
        return (
          <StaggerItem
            as="li"
            key={f.id}
            className={cn(
              'group relative overflow-hidden rounded-lg border bg-background p-4 pl-5 transition-all duration-300 hover:translate-x-1 hover:bg-background',
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                'absolute inset-y-3 left-0 w-[3px] rounded-r-full bg-current',
                t.className,
              )}
            />
            <div className="flex flex-wrap items-center gap-2">
              <SeverityBadge severity={f.severity} />
              <h3 className="font-medium">{f.title}</h3>
            </div>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{f.description}</p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-muted-foreground/80">
              <span>Evidence:</span>
              {onSelectEvidence ? (
                f.supportingEvidenceIds.map((eid) => (
                  <button
                    key={eid}
                    type="button"
                    onClick={() => onSelectEvidence(eid)}
                    className="rounded border border-border bg-secondary px-1.5 py-0.5 text-foreground/90 transition-colors hover:border-primary/60 hover:text-primary"
                  >
                    {eid}
                  </button>
                ))
              ) : (
                <span>{f.supportingEvidenceIds.join(', ')}</span>
              )}
            </div>
          </StaggerItem>
        );
      })}
    </Stagger>
  );
}

const KIND_CLASS: Record<string, string> = {
  verified_external: 'border-primary/60 text-primary',
  model_inference: 'border-sky-400/50 text-sky-400',
  rule_match: 'border-border text-muted-foreground',
};

const KIND_FILTERS: {
  id: 'all' | 'verified_external' | 'model_inference' | 'rule_match';
  label: string;
}[] = [
  { id: 'all', label: 'All' },
  { id: 'verified_external', label: 'Verified' },
  { id: 'model_inference', label: 'AI model' },
  { id: 'rule_match', label: 'Rules' },
];

export function EvidenceTable({ report, activeId }: { report: Report; activeId?: string | null }) {
  const [kind, setKind] = useState<'all' | 'verified_external' | 'model_inference' | 'rule_match'>(
    'all',
  );
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<{ field: 'id' | 'confidence'; dir: 'asc' | 'desc' }>({
    field: 'id',
    dir: 'asc',
  });

  const rows = useMemo(() => {
    const query = q.trim().toLowerCase();
    const filtered = report.evidence.filter((e) => {
      if (e.id === activeId) return true; // a row jumped to from a finding is never filtered out
      if (kind !== 'all' && e.kind !== kind) return false;
      if (!query) return true;
      return `${e.id} ${e.module} ${e.reason} ${e.source}`.toLowerCase().includes(query);
    });
    return [...filtered].sort((a, b) => {
      const cmp =
        sort.field === 'confidence'
          ? a.confidence - b.confidence
          : a.id.localeCompare(b.id, undefined, { numeric: true });
      return sort.dir === 'asc' ? cmp : -cmp;
    });
  }, [report.evidence, kind, q, sort, activeId]);

  const counts = useMemo(() => {
    const map: Record<string, number> = { all: report.evidence.length };
    for (const e of report.evidence) map[e.kind] = (map[e.kind] ?? 0) + 1;
    return map;
  }, [report.evidence]);

  if (!report.evidence.length)
    return <p className="text-sm text-muted-foreground">No evidence items.</p>;

  const toggleSort = (field: 'id' | 'confidence') =>
    setSort((prev) =>
      prev.field === field
        ? { field, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : { field, dir: field === 'confidence' ? 'desc' : 'asc' },
    );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Filter evidence by kind" className="flex flex-wrap gap-1.5">
          {KIND_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setKind(f.id)}
              aria-pressed={kind === f.id}
              className={cn(
                'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                kind === f.id
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground',
              )}
            >
              {f.label} <span className="ml-0.5 font-mono opacity-80">{counts[f.id] ?? 0}</span>
            </button>
          ))}
        </div>
        <div className="relative ml-auto w-full sm:w-64">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filter module, reason, source…"
            aria-label="Filter evidence"
            className="h-9 pl-8 text-xs"
          />
        </div>
      </div>

      <div className="-mx-2 overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm">
          <caption className="sr-only">Evidence supporting the findings</caption>
          <thead className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
            <tr className="border-b">
              <th scope="col" className="px-2 py-3 font-medium">
                <button
                  type="button"
                  onClick={() => toggleSort('id')}
                  className="inline-flex items-center gap-1 uppercase hover:text-foreground"
                >
                  ID
                  <ArrowUpDown aria-hidden="true" className="h-3 w-3" />
                </button>
              </th>
              <th scope="col" className="px-2 py-3 font-medium">
                Kind
              </th>
              <th scope="col" className="px-2 py-3 font-medium">
                Module
              </th>
              <th scope="col" className="px-2 py-3 font-medium">
                Reason
              </th>
              <th scope="col" className="px-2 py-3 font-medium">
                Source
              </th>
              <th scope="col" className="px-2 py-3 font-medium">
                <button
                  type="button"
                  onClick={() => toggleSort('confidence')}
                  className="inline-flex items-center gap-1 uppercase hover:text-foreground"
                >
                  Confidence
                  <ArrowUpDown aria-hidden="true" className="h-3 w-3" />
                </button>
              </th>
              <th scope="col" className="px-2 py-3 font-medium">
                Time
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {rows.map((e, i) => {
              const highlighted = activeId === e.id;
              return (
                <motion.tr
                  key={e.id}
                  id={`ev-row-${e.id}`}
                  initial={{ opacity: 0 }}
                  whileInView={{ opacity: 1 }}
                  viewport={{ once: true }}
                  transition={{ delay: Math.min(i, 12) * 0.03 }}
                  className={cn(
                    'align-top transition-colors hover:bg-secondary',
                    highlighted && 'bg-primary/15 ring-1 ring-inset ring-primary/60',
                  )}
                >
                  <td className="px-2 py-3 font-mono text-xs">{e.id}</td>
                  <td className="px-2 py-3">
                    <Badge className={KIND_CLASS[e.kind]}>
                      {e.kind === 'verified_external' && (
                        <CheckCircle2 aria-hidden="true" className="h-3 w-3" />
                      )}
                      {EVIDENCE_KIND_LABEL[e.kind]}
                    </Badge>
                  </td>
                  <td className="px-2 py-3 font-mono text-xs">{e.module}</td>
                  <td className="px-2 py-3">{e.reason}</td>
                  <td className="px-2 py-3 text-muted-foreground">{e.source}</td>
                  <td className="px-2 py-3">
                    <span className="flex items-center gap-2">
                      <span className="h-1.5 w-12 overflow-hidden rounded-full bg-secondary">
                        <span
                          className="block h-full rounded-full bg-primary"
                          style={{ width: `${Math.round(e.confidence * 100)}%` }}
                        />
                      </span>
                      <span className="font-mono text-xs">{Math.round(e.confidence * 100)}%</span>
                    </span>
                  </td>
                  <td className="px-2 py-3 text-xs text-muted-foreground">
                    {formatDate(e.timestamp)}
                  </td>
                </motion.tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-2 py-6 text-center text-sm text-muted-foreground">
                  No evidence items match the current filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Renders the (redacted) text with highlighted spans that trace to rule / model outputs. */
export function HighlightedText({
  text,
  spans,
}: {
  text: string;
  spans: Report['explanations']['highlightedSpans'];
}) {
  const n = text.length;
  const weight = new Array<number>(n).fill(0);
  const labels = new Array<string>(n).fill('');
  for (const s of spans) {
    for (let i = Math.max(0, s.start); i < Math.min(n, s.end); i++) {
      if (s.weight > weight[i]!) {
        weight[i] = s.weight;
        labels[i] = s.label;
      }
    }
  }
  const segments: { text: string; w: number; label: string }[] = [];
  for (let i = 0; i < n; i++) {
    const last = segments[segments.length - 1];
    if (last && last.w === weight[i] && last.label === labels[i]) last.text += text[i];
    else segments.push({ text: text[i]!, w: weight[i]!, label: labels[i]! });
  }
  return (
    <p className="whitespace-pre-wrap break-words rounded-lg border bg-background p-4 font-mono text-[13.5px] leading-[1.9]">
      {segments.map((s, i) =>
        s.w > 0 ? (
          <mark
            key={i}
            title={s.label}
            className={cn(
              'cursor-help rounded-md px-0.5 text-foreground underline decoration-2 underline-offset-4 transition-all duration-300 hover:brightness-125',
              s.w >= 0.4
                ? 'bg-destructive/25 decoration-destructive'
                : 'bg-warning/20 decoration-warning',
            )}
          >
            {s.text}
            <span className="sr-only"> (flagged: {s.label})</span>
          </mark>
        ) : (
          <span key={i}>{s.text}</span>
        ),
      )}
    </p>
  );
}

export function ModalityChart({ data }: { data: Report['explanations']['modalityContribution'] }) {
  if (!data.length)
    return <p className="text-sm text-muted-foreground">No signals to attribute.</p>;
  const rows = data.map((d) => ({
    name: d.modality.replace('_', ' '),
    value: Math.round(d.contribution * 100),
  }));
  return (
    <figure>
      <div className="h-52" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} layout="vertical" margin={{ left: 8, right: 16 }}>
            <defs>
              <linearGradient id="bar-g" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stopColor="hsl(var(--primary))" />
                <stop offset="1" stopColor="hsl(var(--glow-cyan))" />
              </linearGradient>
            </defs>
            <XAxis
              type="number"
              domain={[0, 100]}
              unit="%"
              axisLine={false}
              tickLine={false}
              tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 11 }}
            />
            <YAxis
              type="category"
              dataKey="name"
              width={84}
              axisLine={false}
              tickLine={false}
              tick={{ fill: 'hsl(var(--foreground))', fontSize: 12 }}
            />
            <Tooltip
              cursor={{ fill: 'hsl(var(--secondary) / 0.6)' }}
              contentStyle={{
                background: 'hsl(var(--card))',
                border: '1px solid hsl(var(--border))',
                borderRadius: 12,
              }}
            />
            <Bar dataKey="value" radius={[0, 8, 8, 0]} animationDuration={1200}>
              {rows.map((r) => (
                <Cell key={r.name} fill="url(#bar-g)" />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="sr-only">
        Share of risk signals by modality: {rows.map((r) => `${r.name} ${r.value}%`).join(', ')}
      </figcaption>
    </figure>
  );
}

export function FeatureContributions({
  items,
}: {
  items: Report['explanations']['featureContributions'];
}) {
  if (!items.length) return null;
  const max = Math.max(...items.map((i) => Math.abs(i.contribution)), 0.0001);
  return (
    <ul className="space-y-2 text-sm">
      {items.slice(0, 12).map((i, k) => (
        <li key={k} className="group flex items-center gap-3">
          <span className="w-40 truncate font-mono text-xs transition-colors group-hover:text-foreground">
            {i.feature}
          </span>
          <span className="h-2 flex-1 overflow-hidden rounded-full bg-secondary">
            <motion.span
              className={cn(
                'block h-2 rounded-full',
                i.contribution > 0
                  ? 'bg-gradient-to-r from-destructive/60 to-destructive'
                  : 'bg-primary',
              )}
              initial={{ width: 0 }}
              whileInView={{ width: `${(Math.abs(i.contribution) / max) * 100}%` }}
              viewport={{ once: true }}
              transition={{ duration: 0.9, delay: k * 0.04, ease: [0.16, 1, 0.3, 1] }}
            />
          </span>
          <span className="w-24 text-right text-xs text-muted-foreground">
            {i.contribution <= 0
              ? 'towards normal'
              : i.module === 'text.fraud_model'
                ? 'towards fraud'
                : 'towards spam'}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function ActionsList({ report }: { report: Report }) {
  return (
    <Stagger as="ol" className="space-y-3">
      {report.recommendedActions.map((a, i) => (
        <StaggerItem
          as="li"
          key={i}
          className="group flex gap-4 rounded-lg border bg-background p-4 transition-all duration-300 hover:border-primary/30 hover:bg-background"
        >
          <span
            aria-hidden="true"
            className="font-mono text-2xl font-semibold leading-none text-muted-foreground/40 transition-colors duration-300 group-hover:text-primary"
          >
            {String(i + 1).padStart(2, '0')}
          </span>
          <div>
            <Badge
              className={cn(
                'mb-1.5 uppercase',
                a.priority === 'immediate'
                  ? 'border-destructive/60 text-destructive'
                  : a.priority === 'recommended'
                    ? 'border-warning/60 text-warning'
                    : '',
              )}
            >
              {a.priority}
            </Badge>
            <p className="font-medium">{a.action}</p>
            <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{a.rationale}</p>
          </div>
        </StaggerItem>
      ))}
    </Stagger>
  );
}

export function LimitationsPanel({ report }: { report: Report }) {
  return (
    <Card id="limitations">
      <CardHeader>
        <CardTitle>Limitations</CardTitle>
        <p className="text-xs text-muted-foreground">
          Checks not performed, sources unavailable, and the difference between a prediction and a
          verified incident.
        </p>
      </CardHeader>
      <CardContent>
        {report.limitations.length ? (
          <ul className="space-y-2 text-sm text-muted-foreground">
            {report.limitations.map((l, i) => (
              <li key={i} className="flex gap-3">
                <span
                  aria-hidden="true"
                  className="mt-2 h-1 w-1 shrink-0 rounded-full bg-warning"
                />
                {l}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">None recorded.</p>
        )}
        <p className="mt-4 rounded-lg border bg-background p-3 text-xs text-muted-foreground">
          Findings are automated assessments. Only items marked “Verified (external)” come from
          independent sources; nothing here proves a crime occurred.
        </p>
      </CardContent>
    </Card>
  );
}

export function TransmissionsPanel({ report }: { report: Report }) {
  return (
    <div className="text-sm">
      {report.externalTransmissions.length ? (
        <ul className="space-y-2">
          {report.externalTransmissions.map((t, i) => (
            <li key={i} className="flex items-start gap-3 rounded-lg border bg-background p-3">
              <Send aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
              <span>
                <strong>{t.service}</strong>: {t.what}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="flex items-center gap-2 text-muted-foreground">
          <CheckCircle2 aria-hidden="true" className="h-4 w-4 text-primary" />
          Nothing from this submission was sent to any external service.
        </p>
      )}
    </div>
  );
}

export function TechnicalAccordion({ report }: { report: Report }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const totalMs = Math.round(
    Object.values(report.technical.timings).reduce(
      (sum, v) => sum + (typeof v === 'number' ? v : 0),
      0,
    ),
  );
  const copyTech = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(report.technical, null, 2));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard unavailable */
    }
  };
  return (
    <div id="technical" className="surface">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="technical-body"
        onClick={() => setOpen(!open)}
        className="group flex w-full items-center justify-between p-6 text-left"
      >
        <span className="flex flex-wrap items-center gap-3 font-semibold tracking-tight">
          <Sigma aria-hidden="true" className="h-4 w-4 text-primary" />
          Technical details
          {totalMs > 0 && (
            <span className="rounded-full border border-border bg-background px-2.5 py-0.5 font-mono text-[11px] font-normal text-muted-foreground">
              {totalMs.toLocaleString()} ms total
            </span>
          )}
        </span>
        <span className="grid h-8 w-8 place-items-center rounded-sm border transition-all duration-500 group-hover:border-primary/50">
          <ChevronDown
            aria-hidden="true"
            className={cn(
              'h-4 w-4 transition-transform duration-500 ease-spring',
              open && 'rotate-180',
            )}
          />
        </span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id="technical-body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden"
          >
            <div className="flex justify-end border-t px-6 pt-4">
              <Button type="button" variant="outline" size="sm" onClick={copyTech}>
                {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                {copied ? 'Copied JSON' : 'Copy technical JSON'}
              </Button>
            </div>
            <div className="grid gap-6 p-6 pt-4 text-sm lg:grid-cols-2">
              <div>
                <h3 className="eyebrow mb-2">Model and rule versions</h3>
                <ul className="space-y-0.5 font-mono text-xs text-muted-foreground">
                  {Object.entries(report.technical.modelVersions).map(([k, v]) => (
                    <li key={k}>
                      {k}: <span className="text-foreground">{v}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="eyebrow mb-2">Timings (ms)</h3>
                <ul className="grid grid-cols-2 gap-x-4 gap-y-0.5 font-mono text-xs text-muted-foreground">
                  {Object.entries(report.technical.timings).map(([k, v]) => (
                    <li key={k}>
                      {k}: <span className="text-foreground">{v}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="eyebrow mb-2">Fusion details</h3>
                <pre className="max-h-64 overflow-auto rounded-lg border bg-background p-3 text-xs">
                  {JSON.stringify(report.technical.fusionDetails, null, 2)}
                </pre>
              </div>
              <div>
                <h3 className="eyebrow mb-2">Module outputs</h3>
                <pre className="max-h-64 overflow-auto rounded-lg border bg-background p-3 text-xs">
                  {JSON.stringify(report.technical.moduleOutputs, null, 2)}
                </pre>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function PdfButton({ reportId }: { reportId: string }) {
  return (
    <a href={reportPdfUrl(reportId)} className={cn(buttonVariants(), 'group')} download>
      <Download aria-hidden="true" className="group-hover:translate-y-0.5" />
      Download PDF
    </a>
  );
}

export function EntitiesList({ report }: { report: Report }) {
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  if (!report.entities.length)
    return <p className="text-sm text-muted-foreground">No entities extracted.</p>;

  const copy = async (val: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedIdx(idx);
      window.setTimeout(() => setCopiedIdx(null), 1500);
    } catch {
      /* ignore */
    }
  };

  return (
    <ul className="flex flex-wrap gap-2">
      {report.entities.map((e, i) => {
        const pivotable = (e.type === 'domain' || e.type === 'url') && !e.value.includes('•');
        return (
          <motion.li
            key={i}
            initial={{ opacity: 0, scale: 0.9 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={{ once: true }}
            transition={{ delay: Math.min(i, 15) * 0.03 }}
            className="flex items-center gap-1"
          >
            <button
              type="button"
              onClick={() => copy(e.value, i)}
              title="Click to copy entity"
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary px-2.5 py-1 font-mono text-xs transition-colors hover:border-primary/50"
            >
              <span className="text-muted-foreground">{e.type}</span>
              <span>{e.value}</span>
              {copiedIdx === i ? (
                <Check aria-hidden="true" className="h-3 w-3 text-primary" />
              ) : (
                <Copy aria-hidden="true" className="h-3 w-3 opacity-50" />
              )}
            </button>
            {pivotable && (
              <Link
                to={`/intelligence?tab=explorer&q=${encodeURIComponent(e.value)}`}
                title={`Search ${e.value} in Threat Intelligence`}
                aria-label={`Search ${e.value} in Threat Intelligence`}
                className="grid h-6 w-6 place-items-center rounded-full border border-border text-muted-foreground transition-colors hover:border-primary/50 hover:text-primary"
              >
                <ExternalLink aria-hidden="true" className="h-3 w-3" />
              </Link>
            )}
          </motion.li>
        );
      })}
    </ul>
  );
}

export function InputsList({ report }: { report: Report }) {
  return (
    <ul className="space-y-2 text-sm">
      {report.inputs.map((i) => (
        <li
          key={i.id}
          className="flex flex-wrap items-center gap-2 rounded-lg border bg-background px-3 py-2"
        >
          <span className="font-mono text-xs text-muted-foreground">{i.id}</span>
          <span className="font-medium">{i.name ?? i.kind}</span>
          <Badge
            className={
              i.status === 'analyzed'
                ? 'border-primary/40 text-primary'
                : 'border-warning/60 text-warning'
            }
          >
            {i.status}
          </Badge>
          <span className="text-xs text-muted-foreground">{i.detectedModalities.join(' · ')}</span>
          {i.parentId && (
            <span className="text-xs text-muted-foreground">(inside {i.parentId})</span>
          )}
        </li>
      ))}
    </ul>
  );
}
