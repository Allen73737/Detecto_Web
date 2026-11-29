import { useQuery } from '@tanstack/react-query';
import { RotateCcw } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ProgressStages } from '@/components/scanner/ProgressStages';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, ErrorNote } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { addHistory } from '@/lib/session';

export function Scan() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const caseId = params.get('case');
  const navigate = useNavigate();
  const handled = useRef(false);

  const { data, error } = useQuery({
    queryKey: ['scan', id],
    queryFn: () => api.scan(id),
    refetchInterval: (q) =>
      q.state.data && ['done', 'failed'].includes(q.state.data.status) ? false : 700,
    retry: 2,
  });

  useEffect(() => {
    if (!data || data.status !== 'done' || !data.reportId || handled.current) return;
    handled.current = true;
    const reportId = data.reportId;
    void (async () => {
      try {
        const report = await api.report(reportId);
        addHistory({
          reportId,
          scanId: id,
          createdAt: report.createdAt,
          expiresAt: report.expiresAt,
          verdict: report.verdict,
          riskScore: report.riskScore,
          category: report.category.primary,
          label:
            report.inputs
              .map((i) => i.name ?? (i.kind === 'url' ? 'Link' : 'Pasted text'))
              .join(', ')
              .slice(0, 80) || 'Scan',
        });
        if (caseId) await api.attachEvidence(caseId, reportId).catch(() => undefined);
      } finally {
        navigate(caseId ? `/cases/${caseId}` : `/report/${reportId}`, { replace: true });
      }
    })();
  }, [data, id, caseId, navigate]);

  return (
    <section aria-labelledby="scan-title" className="mx-auto max-w-xl">
      <h1 id="scan-title" className="text-2xl font-semibold">
        Analysing your submission
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Image text recognition can take a little longer on the free tier.
      </p>
      <Card className="mt-6">
        <CardContent className="pt-5">
          {error ? (
            <ErrorNote error={error} />
          ) : (
            <ProgressStages stage={data?.stage ?? 'queued'} progress={data?.progress ?? 0} />
          )}
          {data?.status === 'failed' && (
            <div className="mt-6 space-y-3">
              <ErrorNote error={data.error ?? 'The analysis failed.'} />
              <Link to="/" className={buttonVariants({ variant: 'outline' })}>
                <RotateCcw aria-hidden="true" />
                Try again
              </Link>
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
