import { useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { RotateCcw, ShieldCheck } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { PageHeader } from '@/components/layout/PageHeader';
import { ProgressStages } from '@/components/scanner/ProgressStages';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, ErrorNote } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { addHistory } from '@/lib/session';

/**
 * Decorative flatbed scan: a document sheet passes under a scan head. The large number is the
 * real server-reported progress; the ruled "text" lines are placeholders, not your content.
 */
function Radar({ progress, failed }: { progress: number; failed: boolean }) {
  const pct = Math.round(progress * 100);
  const lines = [92, 78, 85, 60, 88, 72, 40, 83, 66, 90, 54];
  return (
    <div aria-hidden="true" className="relative mx-auto w-full max-w-[420px]">
      <div className="relative aspect-[1/1.25] overflow-hidden surface">
        <div className="flex items-center justify-between border-b border-foreground/20 px-5 py-3 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
          <span>Specimen</span>
          <span>{failed ? 'Halted' : 'Under analysis'}</span>
        </div>
        <div className="space-y-3 p-5">
          {lines.map((w, i) => (
            <motion.span
              key={i}
              className="block h-2.5 origin-left bg-foreground/15"
              style={{ width: `${w}%` }}
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1, opacity: i / lines.length < progress ? 1 : 0.45 }}
              transition={{ delay: 0.05 * i, duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
            />
          ))}
        </div>
        {!failed && (
          <motion.span
            className="absolute inset-x-0 top-0 h-16 border-b-2 border-primary bg-accent"
            animate={{ y: ['-100%', '640%'] }}
            transition={{ duration: 2.6, repeat: Infinity, ease: [0.65, 0, 0.35, 1] }}
          />
        )}
        <div className="absolute inset-x-0 bottom-0 flex items-end justify-between border-t border-border bg-card px-5 py-4">
          <motion.p
            key={pct}
            initial={{ y: 10, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            className="display text-6xl font-black leading-none tabular-nums"
          >
            {pct}
            <span className="text-2xl text-muted-foreground">%</span>
          </motion.p>
          <p className="eyebrow">{failed ? 'Failed' : 'Scanning'}</p>
        </div>
      </div>
    </div>
  );
}

export function Scan() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const caseId = params.get('case');
  const navigate = useNavigate();
  const handled = useRef(false);
  const qc = useQueryClient();

  const { data, error } = useQuery({
    queryKey: ['scan', id],
    queryFn: () => api.scan(id),
    refetchInterval: (q) =>
      q.state.data && ['done', 'failed'].includes(q.state.data.status) ? false : 400,
    retry: 2,
  });

  useEffect(() => {
    if (!data || data.status !== 'done' || !data.reportId || handled.current) return;
    handled.current = true;
    const reportId = data.reportId;
    void (async () => {
      try {
        const report = await api.report(reportId);
        // Hand the report to the report page so it renders at once, without a second request.
        qc.setQueryData(['report', reportId], report);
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
  }, [data, id, caseId, navigate, qc]);

  const failed = data?.status === 'failed';

  return (
    <section aria-labelledby="scan-title" className="space-y-6">
      <PageHeader
        id="scan-title"
        eyebrow={`Scan ${id.slice(0, 8)}`}
        title="Analysing your submission"
        description="Every stage below is reported live by the analysis engine. Image text recognition can take a little longer on the free tier."
      />
      <div className="grid items-center gap-6 lg:grid-cols-[1fr_1.1fr] xl:gap-10">
        <Radar progress={data?.progress ?? 0} failed={failed} />
        <Card>
          <CardContent className="pt-6">
            {error ? (
              <ErrorNote error={error} />
            ) : (
              <ProgressStages
                stage={data?.stage ?? 'queued'}
                progress={data?.progress ?? 0}
                detail={data?.detail ?? null}
              />
            )}
            {failed && (
              <div className="mt-6 space-y-3">
                <ErrorNote error={data.error ?? 'The analysis failed.'} />
                <Link to="/" className={buttonVariants({ variant: 'outline' })}>
                  <RotateCcw aria-hidden="true" />
                  Try again
                </Link>
              </div>
            )}
            <p className="mt-6 flex items-center gap-2 border-t pt-4 text-xs text-muted-foreground">
              <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5 text-primary" />
              Your file is parsed in an isolated worker and never executed.
            </p>
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
