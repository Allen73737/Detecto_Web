import { useQuery } from '@tanstack/react-query';
import { Lock, TrendingUp } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Scanner } from '@/components/scanner/Scanner';
import { api } from '@/lib/api';
import { categoryLabel } from '@/lib/format';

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
  return (
    <section aria-labelledby="insights" className="mt-12">
      <h2
        id="insights"
        className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground"
      >
        <TrendingUp aria-hidden="true" className="h-4 w-4" />
        Recent threat insights
      </h2>
      {isError || !top.length ? (
        <p className="mt-2 text-sm text-muted-foreground">
          No insights yet. This strip shows the most common scam categories detected on this Detecto
          instance over the last 7 days (real counts, no content stored).
        </p>
      ) : (
        <ul className="mt-3 flex flex-wrap gap-2">
          {top.map(([cat, n]) => (
            <li key={cat} className="rounded-md border px-3 py-1.5 text-sm">
              {categoryLabel(cat)}{' '}
              <span className="text-muted-foreground">
                · {n} scan{n === 1 ? '' : 's'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function Home() {
  return (
    <section aria-labelledby="hero-title" className="mx-auto max-w-3xl">
      <h1 id="hero-title" className="text-4xl font-bold tracking-tight sm:text-5xl">
        Check Before You Trust.
      </h1>
      <p className="mt-3 text-lg text-muted-foreground">
        Paste a message or link, or drop in a screenshot, QR code, PDF, document or email. Detecto
        works out what it is and explains what looks suspicious, why, and what to do next.
      </p>
      <div className="mt-8">
        <Scanner />
      </div>
      <p className="mt-6 flex items-start gap-2 text-sm text-muted-foreground">
        <Lock aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <span>
          No login. Uploads are deleted right after analysis and reports expire after 24 hours.
          Personal details are masked before storage. Any external lookup is listed in your report.{' '}
          <Link to="/privacy" className="text-foreground underline underline-offset-4">
            Privacy notice
          </Link>
        </span>
      </p>
      <RecentInsights />
    </section>
  );
}
