import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Check, Clock, Copy, FileJson, FolderPlus, Printer } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ConversationTimeline } from '@/components/report/ConversationTimeline';
import { FeedbackForm } from '@/components/report/FeedbackForm';
import { FamilyMessage } from '@/components/report/FamilyMessage';
import {
  ActionsList,
  EntitiesList,
  EvidenceTable,
  FeatureContributions,
  FindingsList,
  HighlightedText,
  InputsList,
  LimitationsPanel,
  ModalityChart,
  PdfButton,
  QuantitiesPanel,
  TechnicalAccordion,
  TransmissionsPanel,
  VerdictBanner,
} from '@/components/report/ReportParts';
import { RiskGauge } from '@/components/report/RiskGauge';
import { VERDICT_TONE } from '@/components/report/severity';
import { EASE, Reveal } from '@/components/motion';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, ErrorNote } from '@/components/ui/primitives';
import { api, reportExportUrl } from '@/lib/api';
import { categoryLabel, formatDate, VERDICT_LABEL } from '@/lib/format';
import { cn } from '@/lib/utils';

function Section({
  id,
  title,
  subtitle,
  children,
  className,
}: {
  id: string;
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Reveal as="section" id={id} aria-labelledby={`${id}-h`} className={className}>
      <Card className="h-full">
        <CardHeader>
          <CardTitle id={`${id}-h`}>{title}</CardTitle>
          {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
        </CardHeader>
        <CardContent>{children}</CardContent>
      </Card>
    </Reveal>
  );
}

function useScrollSpy(key: string) {
  const [active, setActive] = useState(key.split(',')[0]);
  useEffect(() => {
    const ids = key ? key.split(',') : [];
    if (typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      (entries) => {
        const vis = entries.filter((e) => e.isIntersecting);
        if (vis.length) setActive(vis[0]!.target.id);
      },
      { rootMargin: '-30% 0px -60% 0px' },
    );
    ids.forEach((id) => {
      const el = document.getElementById(id);
      if (el) obs.observe(el);
    });
    return () => obs.disconnect();
  }, [key]);
  return active;
}

function SkeletonReport() {
  return (
    <div className="space-y-6" aria-busy="true">
      <p className="sr-only">Loading report…</p>
      {[220, 140, 300].map((h, i) => (
        <div key={i} className="surface relative overflow-hidden" style={{ height: h }}>
          <span className="absolute inset-y-0 left-0 w-1/3 animate-shimmer bg-gradient-to-r from-transparent via-foreground/[0.05] to-transparent" />
        </div>
      ))}
    </div>
  );
}

export function Report() {
  const { id = '' } = useParams();
  const [activeEvidence, setActiveEvidence] = useState<string | null>(null);
  const [copiedSummary, setCopiedSummary] = useState<'idle' | 'copied' | 'failed'>('idle');
  const {
    data: report,
    error,
    isPending,
  } = useQuery({ queryKey: ['report', id], queryFn: () => api.report(id) });

  const jumpToEvidence = (eid: string) => {
    setActiveEvidence(eid);
    window.setTimeout(() => {
      document.getElementById(`ev-row-${eid}`)?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 50);
    window.setTimeout(() => setActiveEvidence((cur) => (cur === eid ? null : cur)), 2800);
  };

  const textInputs = report?.inputs.filter((i) => i.redactedText) ?? [];
  const toc = [
    ['overview', 'Overview'],
    ['scores', 'Scores'],
    ['findings', 'Findings'],
    ['actions', 'Next steps'],
    ['warn', 'Warn family'],
    ...(textInputs.length ? [['highlights', 'Highlights']] : []),
    ['evidence', 'Evidence'],
    ['signals', 'Signal sources'],
    ['inputs', 'Inputs & entities'],
    ['limitations', 'Limitations'],
    ['transmissions', 'External calls'],
    ['technical', 'Technical'],
    ['feedback', 'Feedback'],
  ] as [string, string][];
  const active = useScrollSpy(report ? toc.map(([i]) => i).join(',') : '');

  if (isPending) return <SkeletonReport />;
  if (error || !report)
    return (
      <div className="max-w-xl space-y-4">
        <h1 className="text-4xl font-semibold tracking-[-0.01em]">Report unavailable</h1>
        <ErrorNote error={error ?? 'Not found'} />
        <p className="text-sm text-muted-foreground">
          Reports are deleted automatically after 24 hours.
        </p>
      </div>
    );

  const tone = VERDICT_TONE[report.verdict] ?? VERDICT_TONE.inconclusive!;

  return (
    <article aria-labelledby="report-title" className="grid gap-10 xl:grid-cols-[200px_1fr]">
      <aside className="hidden xl:block">
        <nav aria-label="Report sections" className="sticky top-28 space-y-0.5">
          <p className="eyebrow mb-3">On this report</p>
          {toc.map(([tid, label]) => (
            <a
              key={tid}
              href={`#${tid}`}
              className={cn(
                'relative block rounded-lg py-1.5 pl-4 text-[13px] transition-colors duration-300',
                active === tid ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {active === tid && (
                <motion.span
                  layoutId="toc-active"
                  className="absolute inset-y-1 left-0 w-[3px] bg-primary"
                  transition={{ type: 'spring', stiffness: 400, damping: 34 }}
                />
              )}
              {label}
            </a>
          ))}
        </nav>
      </aside>

      <div className="min-w-0 space-y-6">
        <header className="flex flex-col gap-5 border-b border-border pb-8 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <motion.p
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="eyebrow mb-4"
            >
              <span className="h-2 w-2" style={{ background: tone.stroke }} />
              Report {report.id.slice(0, 8)}
            </motion.p>
            <motion.h1
              id="report-title"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, ease: EASE }}
              className="display text-[clamp(2.6rem,6vw,4.6rem)] font-extrabold leading-[1.02] tracking-[-0.04em]"
            >
              Analysis report
            </motion.h1>
            <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
              <Clock aria-hidden="true" className="h-3.5 w-3.5" />
              Created {formatDate(report.createdAt)} · deleted automatically{' '}
              {formatDate(report.expiresAt)}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 print:hidden">
            <PdfButton reportId={report.id} />
            <a
              href={reportExportUrl(report.id, 'json')}
              download
              className={buttonVariants({ variant: 'outline' })}
            >
              <FileJson aria-hidden="true" />
              Export JSON
            </a>
            <Button
              type="button"
              variant="outline"
              onClick={async () => {
                const lines = [
                  `Detecto Report ${report.id.slice(0, 8)}`,
                  `Verdict: ${VERDICT_LABEL[report.verdict] ?? report.verdict}`,
                  `Risk score: ${report.riskScore === null ? 'n/a' : `${Math.round(report.riskScore)}/100`}`,
                  `Category: ${categoryLabel(report.category.primary)}`,
                  `Summary: ${report.executiveSummary}`,
                  `Findings (${report.findings.length}): ${report.findings.map((f) => f.title).join('; ')}`,
                ];
                try {
                  await navigator.clipboard.writeText(lines.join('\n'));
                  setCopiedSummary('copied');
                } catch {
                  setCopiedSummary('failed'); // clipboard blocked (permissions or not HTTPS)
                }
                window.setTimeout(() => setCopiedSummary('idle'), 2200);
              }}
            >
              {copiedSummary === 'copied' ? (
                <Check aria-hidden="true" />
              ) : (
                <Copy aria-hidden="true" />
              )}
              <span aria-live="polite">
                {copiedSummary === 'copied'
                  ? 'Copied'
                  : copiedSummary === 'failed'
                    ? 'Copy blocked'
                    : 'Copy summary'}
              </span>
            </Button>
            <Button type="button" variant="outline" onClick={() => window.print()}>
              <Printer aria-hidden="true" />
              Print
            </Button>
            <Link
              to={`/cases?attach=${report.id}`}
              className={cn(buttonVariants({ variant: 'outline' }), 'group')}
            >
              <FolderPlus aria-hidden="true" className="group-hover:-rotate-6" />
              Add to a case
            </Link>
          </div>
        </header>

        <Reveal as="section" id="overview" aria-label="Overview">
          <div
            className="relative grid gap-6 overflow-hidden surface p-6 pt-8 lg:grid-cols-[1fr_300px] lg:p-8 lg:pt-10"
            style={{ ['--tone' as string]: tone.stroke }}
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-1"
              style={{ backgroundColor: 'var(--tone)' }}
            />
            <div className="relative space-y-5">
              <VerdictBanner report={report} />
              <div>
                <h2 className="eyebrow mb-2">Summary</h2>
                <p className="text-[17px] leading-relaxed">{report.executiveSummary}</p>
                <p className="mt-3 text-xs text-muted-foreground">
                  {report.summarySource === 'llm'
                    ? 'Rephrased by an AI language model from the findings below (it may not add facts).'
                    : 'Written from fixed templates using the findings below.'}
                </p>
              </div>
            </div>
            <div className="relative grid place-items-center rounded-lg border bg-background p-5">
              <RiskGauge score={report.riskScore} verdict={report.verdict} />
            </div>
          </div>
        </Reveal>

        <Section
          id="scores"
          title="Scores — four separate things"
          subtitle="Bands (uncalibrated, illustrative): 0–19 low · 20–39 limited · 40–59 moderate · 60–79 high · 80–100 critical."
        >
          <QuantitiesPanel report={report} />
        </Section>

        <div className="grid gap-6 2xl:grid-cols-2">
          <Section
            id="findings"
            title="What we found"
            subtitle="Click any evidence ID to highlight its row in the Evidence table."
          >
            <FindingsList report={report} onSelectEvidence={jumpToEvidence} />
          </Section>
          <Section id="actions" title="What to do next">
            <ActionsList report={report} />
          </Section>
        </div>

        <ConversationTimeline report={report} />

        <Section
          id="warn"
          title="Warn family and friends"
          subtitle="A short, plain message you can forward. It has no link to this report and none of the text you checked."
        >
          <FamilyMessage report={report} />
        </Section>

        {textInputs.length > 0 && (
          <Section
            id="highlights"
            title="Highlighted text"
            subtitle="Highlights come from rule matches and the text model's most influential words. Personal details are masked (•)."
          >
            <div className="grid gap-6 2xl:grid-cols-[1.3fr_1fr]">
              <div className="space-y-4">
                {textInputs.map((i) => (
                  <div key={i.id}>
                    <p className="mb-2 font-mono text-[11px] text-muted-foreground">
                      {i.id} · {i.name ?? i.kind}
                    </p>
                    <HighlightedText
                      text={i.redactedText ?? ''}
                      spans={report.explanations.highlightedSpans.filter((s) => s.inputId === i.id)}
                    />
                  </div>
                ))}
              </div>
              {report.explanations.featureContributions.length > 0 && (
                <div>
                  <h3 className="mb-3 text-sm font-medium">Text model: word contributions</h3>
                  <FeatureContributions items={report.explanations.featureContributions} />
                </div>
              )}
            </div>
          </Section>
        )}

        <Section
          id="evidence"
          title="Evidence"
          subtitle="Filter by source type, search across reasons, or sort by confidence."
        >
          <EvidenceTable report={report} activeId={activeEvidence} />
        </Section>

        <div className="grid gap-6 lg:grid-cols-2">
          <Section id="signals" title="Where the signals came from">
            <ModalityChart data={report.explanations.modalityContribution} />
          </Section>
          <Section id="inputs" title="Inputs and entities">
            <div className="space-y-4">
              <InputsList report={report} />
              <EntitiesList report={report} />
            </div>
          </Section>
        </div>

        <Reveal>
          <LimitationsPanel report={report} />
        </Reveal>

        <Section id="transmissions" title="Data sent to external services">
          <TransmissionsPanel report={report} />
        </Section>

        <Reveal>
          <TechnicalAccordion report={report} />
        </Reveal>

        <Section id="feedback" title="Feedback">
          <FeedbackForm reportId={report.id} />
        </Section>
      </div>
    </article>
  );
}
