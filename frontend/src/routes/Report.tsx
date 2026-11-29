import { useQuery } from '@tanstack/react-query';
import { Clock, FolderPlus } from 'lucide-react';
import { useParams, Link } from 'react-router-dom';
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
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, ErrorNote } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/format';

export function Report() {
  const { id = '' } = useParams();
  const {
    data: report,
    error,
    isPending,
  } = useQuery({ queryKey: ['report', id], queryFn: () => api.report(id) });

  if (isPending) return <p className="text-muted-foreground">Loading report…</p>;
  if (error || !report)
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <h1 className="text-2xl font-semibold">Report unavailable</h1>
        <ErrorNote error={error ?? 'Not found'} />
        <p className="text-sm text-muted-foreground">
          Reports are deleted automatically after 24 hours.
        </p>
      </div>
    );

  const textInputs = report.inputs.filter((i) => i.redactedText);

  return (
    <article aria-labelledby="report-title" className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 id="report-title" className="text-2xl font-semibold">
            Analysis report
          </h1>
          <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
            <Clock aria-hidden="true" className="h-3.5 w-3.5" />
            Created {formatDate(report.createdAt)} · deleted automatically{' '}
            {formatDate(report.expiresAt)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <PdfButton reportId={report.id} />
          <Link to={`/cases?attach=${report.id}`} className={buttonVariants({ variant: 'ghost' })}>
            <FolderPlus aria-hidden="true" />
            Add to a case
          </Link>
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <VerdictBanner report={report} />
          <Card>
            <CardHeader>
              <CardTitle>Summary</CardTitle>
            </CardHeader>
            <CardContent>
              <p>{report.executiveSummary}</p>
              <p className="mt-2 text-xs text-muted-foreground">
                {report.summarySource === 'llm'
                  ? 'Rephrased by an AI language model from the findings below (it may not add facts).'
                  : 'Written from fixed templates using the findings below.'}
              </p>
            </CardContent>
          </Card>
        </div>
        <Card>
          <CardContent className="pt-5">
            <RiskGauge score={report.riskScore} verdict={report.verdict} />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Scores — four separate things</CardTitle>
        </CardHeader>
        <CardContent>
          <QuantitiesPanel report={report} />
          <p className="mt-3 text-xs text-muted-foreground">
            Bands (uncalibrated, illustrative): 0–19 low · 20–39 limited · 40–59 moderate · 60–79
            high · 80–100 critical.
          </p>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>What we found</CardTitle>
          </CardHeader>
          <CardContent>
            <FindingsList report={report} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>What to do next</CardTitle>
          </CardHeader>
          <CardContent>
            <ActionsList report={report} />
          </CardContent>
        </Card>
      </div>

      {textInputs.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Highlighted text</CardTitle>
            <p className="text-xs text-muted-foreground">
              Highlights come from rule matches and the text model's most influential words.
              Personal details are masked (•).
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            {textInputs.map((i) => (
              <div key={i.id}>
                <p className="mb-1 text-xs text-muted-foreground">
                  {i.id} · {i.name ?? i.kind}
                </p>
                <HighlightedText
                  text={i.redactedText ?? ''}
                  spans={report.explanations.highlightedSpans.filter((s) => s.inputId === i.id)}
                />
              </div>
            ))}
            {report.explanations.featureContributions.length > 0 && (
              <div>
                <h3 className="mb-2 text-sm font-medium">Text model: word contributions</h3>
                <FeatureContributions items={report.explanations.featureContributions} />
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Evidence</CardTitle>
        </CardHeader>
        <CardContent>
          <EvidenceTable report={report} />
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Where the signals came from</CardTitle>
          </CardHeader>
          <CardContent>
            <ModalityChart data={report.explanations.modalityContribution} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Inputs and entities</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <InputsList report={report} />
            <EntitiesList report={report} />
          </CardContent>
        </Card>
      </div>

      <LimitationsPanel report={report} />

      <Card>
        <CardHeader>
          <CardTitle>Data sent to external services</CardTitle>
        </CardHeader>
        <CardContent>
          <TransmissionsPanel report={report} />
        </CardContent>
      </Card>

      <TechnicalAccordion report={report} />

      <Card>
        <CardHeader>
          <CardTitle>Feedback</CardTitle>
        </CardHeader>
        <CardContent>
          <FeedbackForm reportId={report.id} />
        </CardContent>
      </Card>
    </article>
  );
}
