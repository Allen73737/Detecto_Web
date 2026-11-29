import { CheckCircle2, ChevronDown, Download, Send } from 'lucide-react';
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Badge, Card, CardContent, CardHeader, CardTitle } from '@/components/ui/primitives';
import { buttonVariants } from '@/components/ui/button';
import { reportPdfUrl } from '@/lib/api';
import { categoryLabel, EVIDENCE_KIND_LABEL, formatDate } from '@/lib/format';
import type { Report } from '@/lib/types';
import { cn } from '@/lib/utils';
import { SeverityBadge, VERDICT_TONE } from './severity';

export function VerdictBanner({ report }: { report: Report }) {
  const tone = VERDICT_TONE[report.verdict] ?? VERDICT_TONE.inconclusive!;
  return (
    <div
      role="status"
      className={cn('flex items-start gap-3 rounded-lg border-2 p-4', tone.className)}
    >
      <tone.Icon aria-hidden="true" className="mt-0.5 h-7 w-7 shrink-0" />
      <div>
        <p className="text-xl font-bold">{tone.label}</p>
        <p className="text-sm text-foreground">
          {report.verdict === 'inconclusive'
            ? 'Detecto could not analyse this reliably. This is not a sign that it is safe.'
            : report.verdict === 'low'
              ? 'No strong scam indicators were found. This is not a guarantee of safety.'
              : `Most likely: ${categoryLabel(report.category.primary)}`}
        </p>
      </div>
    </div>
  );
}

/** The four quantities, kept visibly separate. */
export function QuantitiesPanel({ report }: { report: Report }) {
  const items = [
    {
      label: 'Risk score',
      value: report.riskScore === null ? 'n/a' : `${Math.round(report.riskScore)} / 100`,
      help: 'Heuristic severity from combining all checks. A 90 is NOT a 90% chance of fraud.',
    },
    {
      label: 'Model confidence',
      value:
        report.modelConfidence === null ? 'n/a' : `${Math.round(report.modelConfidence * 100)}%`,
      help: 'How sure the text classifier is of its own prediction. Not the same as fraud likelihood.',
    },
    {
      label: 'Fraud probability',
      value:
        report.fraudProbability === null
          ? 'Not available'
          : `${Math.round(report.fraudProbability * 100)}%`,
      help: 'Only shown when a model calibrated on real fraud outcomes supports it. None does yet.',
    },
    {
      label: 'External evidence',
      value: report.externalEvidenceStrength,
      help: 'Strength of independent evidence, e.g. listings in threat-intelligence feeds.',
    },
  ];
  return (
    <dl className="grid gap-3 sm:grid-cols-2">
      {items.map((i) => (
        <div key={i.label} className="rounded-md border p-3">
          <dt className="text-xs uppercase tracking-wide text-muted-foreground">{i.label}</dt>
          <dd className="mt-1 text-lg font-semibold capitalize">{i.value}</dd>
          <dd className="mt-1 text-xs text-muted-foreground">{i.help}</dd>
        </div>
      ))}
    </dl>
  );
}

export function FindingsList({ report }: { report: Report }) {
  if (!report.findings.length)
    return <p className="text-sm text-muted-foreground">No warning signs were recorded.</p>;
  return (
    <ul className="space-y-3">
      {report.findings.map((f) => (
        <li key={f.id} className="rounded-md border p-3">
          <div className="flex flex-wrap items-center gap-2">
            <SeverityBadge severity={f.severity} />
            <h3 className="font-medium">{f.title}</h3>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{f.description}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Evidence: {f.supportingEvidenceIds.join(', ')}
          </p>
        </li>
      ))}
    </ul>
  );
}

const KIND_CLASS: Record<string, string> = {
  verified_external: 'border-primary/60 text-primary',
  model_inference: 'border-sky-400/50 text-sky-400',
  rule_match: 'border-border text-muted-foreground',
};

export function EvidenceTable({ report }: { report: Report }) {
  if (!report.evidence.length)
    return <p className="text-sm text-muted-foreground">No evidence items.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-sm">
        <caption className="sr-only">Evidence supporting the findings</caption>
        <thead className="text-xs uppercase text-muted-foreground">
          <tr>
            <th scope="col" className="py-2 pr-3">
              ID
            </th>
            <th scope="col" className="py-2 pr-3">
              Kind
            </th>
            <th scope="col" className="py-2 pr-3">
              Module
            </th>
            <th scope="col" className="py-2 pr-3">
              Reason
            </th>
            <th scope="col" className="py-2 pr-3">
              Source
            </th>
            <th scope="col" className="py-2 pr-3">
              Confidence
            </th>
            <th scope="col" className="py-2">
              Time
            </th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {report.evidence.map((e) => (
            <tr key={e.id} className="align-top">
              <td className="py-2 pr-3 font-mono text-xs">{e.id}</td>
              <td className="py-2 pr-3">
                <Badge className={KIND_CLASS[e.kind]}>
                  {e.kind === 'verified_external' && (
                    <CheckCircle2 aria-hidden="true" className="h-3 w-3" />
                  )}
                  {EVIDENCE_KIND_LABEL[e.kind]}
                </Badge>
              </td>
              <td className="py-2 pr-3 font-mono text-xs">{e.module}</td>
              <td className="py-2 pr-3">{e.reason}</td>
              <td className="py-2 pr-3 text-muted-foreground">{e.source}</td>
              <td className="py-2 pr-3">{Math.round(e.confidence * 100)}%</td>
              <td className="py-2 text-xs text-muted-foreground">{formatDate(e.timestamp)}</td>
            </tr>
          ))}
        </tbody>
      </table>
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
    <p className="whitespace-pre-wrap break-words rounded-md border bg-background p-3 font-mono text-sm leading-relaxed">
      {segments.map((s, i) =>
        s.w > 0 ? (
          <mark
            key={i}
            title={s.label}
            className={cn(
              'rounded px-0.5 text-foreground underline decoration-2 underline-offset-2',
              s.w >= 0.4
                ? 'bg-destructive/30 decoration-destructive'
                : 'bg-warning/25 decoration-warning',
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
      <div className="h-48" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} layout="vertical" margin={{ left: 8, right: 16 }}>
            <XAxis
              type="number"
              domain={[0, 100]}
              unit="%"
              tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 12 }}
            />
            <YAxis
              type="category"
              dataKey="name"
              width={80}
              tick={{ fill: 'hsl(var(--foreground))', fontSize: 12 }}
            />
            <Tooltip
              cursor={{ fill: 'hsl(var(--secondary))' }}
              contentStyle={{
                background: 'hsl(var(--card))',
                border: '1px solid hsl(var(--border))',
              }}
            />
            <Bar dataKey="value" radius={4}>
              {rows.map((r) => (
                <Cell key={r.name} fill="hsl(var(--primary))" />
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
    <ul className="space-y-1 text-sm">
      {items.slice(0, 12).map((i, k) => (
        <li key={k} className="flex items-center gap-2">
          <span className="w-40 truncate font-mono text-xs">{i.feature}</span>
          <span className="h-2 flex-1 rounded bg-secondary">
            <span
              className={cn(
                'block h-2 rounded',
                i.contribution > 0 ? 'bg-destructive/70' : 'bg-primary/70',
              )}
              style={{ width: `${(Math.abs(i.contribution) / max) * 100}%` }}
            />
          </span>
          <span className="w-24 text-right text-xs text-muted-foreground">
            {i.contribution > 0 ? 'towards spam' : 'towards normal'}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function ActionsList({ report }: { report: Report }) {
  return (
    <ol className="space-y-2">
      {report.recommendedActions.map((a, i) => (
        <li key={i} className="rounded-md border p-3">
          <Badge
            className={cn(
              'mb-1',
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
          <p className="text-sm text-muted-foreground">{a.rationale}</p>
        </li>
      ))}
    </ol>
  );
}

export function LimitationsPanel({ report }: { report: Report }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Limitations</CardTitle>
        <p className="text-xs text-muted-foreground">
          Checks not performed, sources unavailable, and the difference between a prediction and a
          verified incident.
        </p>
      </CardHeader>
      <CardContent>
        {report.limitations.length ? (
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            {report.limitations.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">None recorded.</p>
        )}
        <p className="mt-3 text-xs text-muted-foreground">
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
        <ul className="space-y-1">
          {report.externalTransmissions.map((t, i) => (
            <li key={i} className="flex items-start gap-2">
              <Send
                aria-hidden="true"
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground"
              />
              <span>
                <strong>{t.service}</strong>: {t.what}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">
          Nothing from this submission was sent to any external service.
        </p>
      )}
    </div>
  );
}

export function TechnicalAccordion({ report }: { report: Report }) {
  return (
    <details className="group rounded-lg border">
      <summary className="flex cursor-pointer list-none items-center justify-between p-4 font-medium">
        Technical details
        <ChevronDown
          aria-hidden="true"
          className="h-4 w-4 transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="space-y-4 border-t p-4 text-sm">
        <div>
          <h3 className="mb-1 font-medium">Model and rule versions</h3>
          <ul className="font-mono text-xs text-muted-foreground">
            {Object.entries(report.technical.modelVersions).map(([k, v]) => (
              <li key={k}>
                {k}: {v}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="mb-1 font-medium">Timings (ms)</h3>
          <ul className="grid grid-cols-2 gap-x-4 font-mono text-xs text-muted-foreground sm:grid-cols-3">
            {Object.entries(report.technical.timings).map(([k, v]) => (
              <li key={k}>
                {k}: {v}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="mb-1 font-medium">Fusion details</h3>
          <pre className="max-h-64 overflow-auto rounded bg-background p-2 text-xs">
            {JSON.stringify(report.technical.fusionDetails, null, 2)}
          </pre>
        </div>
        <div>
          <h3 className="mb-1 font-medium">Module outputs</h3>
          <pre className="max-h-80 overflow-auto rounded bg-background p-2 text-xs">
            {JSON.stringify(report.technical.moduleOutputs, null, 2)}
          </pre>
        </div>
      </div>
    </details>
  );
}

export function PdfButton({ reportId }: { reportId: string }) {
  return (
    <a href={reportPdfUrl(reportId)} className={buttonVariants({ variant: 'outline' })} download>
      <Download aria-hidden="true" />
      Download PDF
    </a>
  );
}

export function EntitiesList({ report }: { report: Report }) {
  if (!report.entities.length)
    return <p className="text-sm text-muted-foreground">No entities extracted.</p>;
  return (
    <ul className="flex flex-wrap gap-2">
      {report.entities.map((e, i) => (
        <li key={i}>
          <Badge className="font-mono">
            <span className="text-muted-foreground">{e.type}</span> {e.value}
          </Badge>
        </li>
      ))}
    </ul>
  );
}

export function InputsList({ report }: { report: Report }) {
  return (
    <ul className="space-y-1 text-sm">
      {report.inputs.map((i) => (
        <li key={i.id} className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs text-muted-foreground">{i.id}</span>
          <span>{i.name ?? i.kind}</span>
          <Badge className={i.status === 'analyzed' ? '' : 'border-warning/60 text-warning'}>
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
