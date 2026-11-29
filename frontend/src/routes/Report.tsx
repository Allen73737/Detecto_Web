import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Clock, FolderPlus } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { FeedbackForm } from '@/components/report/FeedbackForm';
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
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, ErrorNote } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/format';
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
        <div
          key={i}
          className="relative overflow-hidden rounded-2xl border bg-card/60"
          style={{ height: h }}
        >
          <span className="absolute inset-y-0 left-0 w-1/3 animate-shimmer bg-gradient-to-r from-transparent via-foreground/[0.05] to-transparent" />
        </div>
      ))}
    </div>
  );
}

export function Report() {
  const { id = '' } = useParams();
  const {
    data: report,
    error,
    isPending,
  } = useQuery({ queryKey: ['report', id], queryFn: () => api.report(id) });

  const textInputs = report?.inputs.filter((i) => i.redactedText) ?? [];
  const toc = [
    ['overview', 'Overview'],
    ['scores', 'Scores'],
    ['findings', 'Findings'],
    ['actions', 'Next steps'],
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
        <h1 className="text-4xl font-semibold tracking-tightest">Report unavailable</h1>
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
                  className="absolute inset-y-1 left-0 w-[2px] rounded-full bg-primary shadow-[0_0_10px_hsl(var(--primary))]"
                  transition={{ type: 'spring', stiffness: 400, damping: 34 }}
                />
              )}
              {label}
            </a>
          ))}
        </nav>
      </aside>

      <div className="min-w-0 space-y-6">
        <header className="flex flex-col gap-5 border-b pb-8 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <motion.p
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="eyebrow mb-4"
            >
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: tone.stroke }} />
              Report {report.id.slice(0, 8)}
            </motion.p>
            <motion.h1
              id="report-title"
              initial={{ opacity: 0, y: 16, filter: 'blur(6px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              transition={{ duration: 0.7, ease: EASE }}
              className="text-[clamp(2.2rem,4.6vw,3.6rem)] font-semibold leading-none tracking-tightest"
            >
              Analysis report
            </motion.h1>
            <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
              <Clock aria-hidden="true" className="h-3.5 w-3.5" />
              Created {formatDate(report.createdAt)} · deleted automatically{' '}
              {formatDate(report.expiresAt)}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <PdfButton reportId={report.id} />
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
            className="relative grid gap-6 overflow-hidden rounded-3xl border bg-card/70 p-6 shadow-card backdrop-blur lg:grid-cols-[1fr_300px] lg:p-8"
            style={{ ['--tone' as string]: tone.stroke }}
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full blur-[90px]"
              style={{ background: 'color-mix(in srgb, var(--tone) 30%, transparent)' }}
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
            <div className="relative grid place-items-center rounded-2xl border bg-background/40 p-5">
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
          <Section id="findings" title="What we found">
            <FindingsList report={report} />
          </Section>
          <Section id="actions" title="What to do next">
            <ActionsList report={report} />
          </Section>
        </div>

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

        <Section id="evidence" title="Evidence">
          <EvidenceTable report={report} />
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
