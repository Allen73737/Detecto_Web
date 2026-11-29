import { useQuery } from '@tanstack/react-query';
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

/** Decorative radar sweep; the number in the middle is the real server-reported progress. */
function Radar({ progress, failed }: { progress: number; failed: boolean }) {
  return (
    <div aria-hidden="true" className="relative mx-auto aspect-square w-full max-w-[420px]">
      {[1, 0.78, 0.56, 0.34].map((s, i) => (
        <motion.span
          key={s}
          className="absolute inset-0 m-auto rounded-full border border-primary/20"
          style={{ width: `${s * 100}%`, height: `${s * 100}%` }}
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: i * 0.1, duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
        />
      ))}
      <span className="absolute inset-0 m-auto h-px w-full bg-gradient-to-r from-transparent via-primary/20 to-transparent" />
      <span className="absolute inset-0 m-auto h-full w-px bg-gradient-to-b from-transparent via-primary/20 to-transparent" />
      {!failed && (
        <span
          className="absolute inset-0 animate-spin-slow rounded-full"
          style={{
            background:
              'conic-gradient(from 0deg, transparent 0deg, transparent 290deg, hsl(var(--primary) / 0.35) 350deg, hsl(var(--primary) / 0.6) 360deg)',
            maskImage: 'radial-gradient(circle, #000 69%, transparent 70%)',
          }}
        />
      )}
      {[
        [22, 30],
        [70, 24],
        [62, 72],
        [30, 66],
      ].map(([x, y], i) => (
        <motion.span
          key={i}
          className="absolute h-2 w-2 rounded-full bg-primary shadow-[0_0_14px_hsl(var(--primary))]"
          style={{ left: `${x}%`, top: `${y}%` }}
          animate={{ opacity: [0, 1, 0], scale: [0.4, 1, 0.4] }}
          transition={{ duration: 2.4, repeat: Infinity, delay: i * 0.6 }}
        />
      ))}
      <div className="absolute inset-0 grid place-items-center">
        <div className="grid h-36 w-36 place-items-center rounded-full border bg-card/80 shadow-glow backdrop-blur">
          <div className="text-center">
            <motion.p
              key={Math.round(progress * 100)}
              initial={{ y: 8, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              className="text-4xl font-semibold tabular-nums tracking-tight"
            >
              {Math.round(progress * 100)}
              <span className="text-lg text-muted-foreground">%</span>
            </motion.p>
            <p className="eyebrow mt-1 justify-center">{failed ? 'Failed' : 'Scanning'}</p>
          </div>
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

  const failed = data?.status === 'failed';

  return (
    <section aria-labelledby="scan-title" className="space-y-10">
      <PageHeader
        id="scan-title"
        eyebrow={`Scan ${id.slice(0, 8)}`}
        title="Analysing your submission"
        description="Every stage below is reported live by the analysis engine. Image text recognition can take a little longer on the free tier."
      />
      <div className="grid items-center gap-10 lg:grid-cols-[1fr_1.1fr]">
        <Radar progress={data?.progress ?? 0} failed={failed} />
        <Card>
          <CardContent className="pt-6">
            {error ? (
              <ErrorNote error={error} />
            ) : (
              <ProgressStages stage={data?.stage ?? 'queued'} progress={data?.progress ?? 0} />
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
