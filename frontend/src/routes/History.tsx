import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Clock, Download, RefreshCw, ScanSearch, Search, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader } from '@/components/layout/PageHeader';
import { VERDICT_TONE } from '@/components/report/severity';
import { Button, buttonVariants } from '@/components/ui/button';
import { Badge, Input, Select } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { csvCell, downloadFile } from '@/lib/download';
import { categoryLabel, formatDate } from '@/lib/format';
import { clearHistory, readHistory, removeHistory, type HistoryEntry } from '@/lib/session';
import { cn } from '@/lib/utils';

type VerdictFilter = 'all' | 'high' | 'moderate' | 'low' | 'inconclusive';
type SortMode = 'newest' | 'risk_desc' | 'risk_asc';

const FILTER_OPTIONS: { id: VerdictFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'high', label: 'High / Critical' },
  { id: 'moderate', label: 'Moderate' },
  { id: 'low', label: 'Low / Limited' },
  { id: 'inconclusive', label: 'Inconclusive' },
];

export function History() {
  const [items, setItems] = useState<HistoryEntry[]>(readHistory);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<VerdictFilter>('all');
  const [sort, setSort] = useState<SortMode>('newest');
  const [syncing, setSyncing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [note, setNote] = useState('');

  // Deletes this browser's list AND this session's reports on the server; cannot be undone.
  const deleteAll = async () => {
    setConfirming(false);
    clearHistory();
    setItems([]);
    try {
      const { deleted } = await api.clearServerHistory();
      setNote(`History deleted, including ${deleted} report(s) on the server.`);
    } catch {
      setNote(
        'Deleted from this browser, but the server could not be reached. Its copies expire within 24 hours.',
      );
    }
  };

  const syncWithServer = useCallback(async () => {
    setSyncing(true);
    try {
      const { items: remote } = await api.serverHistory();
      const local = readHistory();
      const byId = new Map<string, HistoryEntry>(local.map((h) => [h.reportId, h]));
      const now = Date.now();
      for (const r of remote) {
        if (new Date(r.expiresAt).getTime() <= now) continue;
        if (!byId.has(r.reportId)) {
          byId.set(r.reportId, {
            reportId: r.reportId,
            scanId: r.scanId ?? '',
            createdAt: r.createdAt,
            expiresAt: r.expiresAt,
            verdict: r.verdict,
            riskScore: r.riskScore,
            category: r.category,
            label: `Report ${r.reportId.slice(0, 8)}`,
          });
        }
      }
      setItems(Array.from(byId.values()));
    } catch {
      /* gateway offline: keep showing localStorage entries */
    } finally {
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    void syncWithServer();
  }, [syncWithServer]);

  const stats = useMemo(() => {
    const highCount = items.filter((h) => h.verdict === 'high' || h.verdict === 'critical').length;
    const scored = items.filter((h) => h.riskScore !== null);
    const avgScore = scored.length
      ? Math.round(scored.reduce((s, h) => s + (h.riskScore ?? 0), 0) / scored.length)
      : null;
    const catCounts = new Map<string, number>();
    for (const h of items) {
      if (h.category && h.category !== 'unknown') {
        catCounts.set(h.category, (catCounts.get(h.category) ?? 0) + 1);
      }
    }
    const topCategory = [...catCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    return { total: items.length, highCount, avgScore, topCategory };
  }, [items]);

  const visible = useMemo(() => {
    const query = q.trim().toLowerCase();
    const filtered = items.filter((h) => {
      if (filter === 'high' && h.verdict !== 'high' && h.verdict !== 'critical') return false;
      if (filter === 'moderate' && h.verdict !== 'moderate') return false;
      if (filter === 'low' && h.verdict !== 'low' && h.verdict !== 'limited') return false;
      if (filter === 'inconclusive' && h.verdict !== 'inconclusive') return false;
      if (!query) return true;
      return `${h.label} ${h.category} ${categoryLabel(h.category)} ${h.verdict} ${h.reportId}`
        .toLowerCase()
        .includes(query);
    });
    return [...filtered].sort((a, b) => {
      if (sort === 'risk_desc') return (b.riskScore ?? -1) - (a.riskScore ?? -1);
      if (sort === 'risk_asc') return (a.riskScore ?? 999) - (b.riskScore ?? 999);
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [items, q, filter, sort]);

  const exportCsv = () => {
    const header = [
      'reportId',
      'label',
      'verdict',
      'riskScore',
      'category',
      'createdAt',
      'expiresAt',
    ]
      .map(csvCell)
      .join(',');
    const lines = visible.map((h) =>
      [h.reportId, h.label, h.verdict, h.riskScore, h.category, h.createdAt, h.expiresAt]
        .map(csvCell)
        .join(','),
    );
    downloadFile([header, ...lines].join('\n'), 'detecto-history.csv', 'text/csv');
  };

  return (
    <section aria-labelledby="history-title" className="space-y-6">
      <PageHeader
        id="history-title"
        eyebrow="Your checks"
        title="Your scan history"
        description="Saved in this browser and matched with this browser's session on the server. Reports expire on the server after 24 hours."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => void syncWithServer()} disabled={syncing}>
              <RefreshCw aria-hidden="true" className={cn(syncing && 'animate-spin')} />
              Sync
            </Button>
            {items.length > 0 && (
              <>
                <Button variant="outline" onClick={exportCsv}>
                  <Download aria-hidden="true" />
                  CSV
                </Button>
                <Button
                  variant="outline"
                  onClick={() =>
                    downloadFile(
                      JSON.stringify(visible, null, 2),
                      'detecto-history.json',
                      'application/json',
                    )
                  }
                >
                  <Download aria-hidden="true" />
                  JSON
                </Button>
                {confirming ? (
                  <>
                    <Button
                      className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                      onClick={() => void deleteAll()}
                    >
                      <Trash2 aria-hidden="true" />
                      Yes, delete all
                    </Button>
                    <Button variant="ghost" onClick={() => setConfirming(false)}>
                      Cancel
                    </Button>
                  </>
                ) : (
                  <Button variant="outline" onClick={() => setConfirming(true)}>
                    <Trash2 aria-hidden="true" />
                    Delete all history
                  </Button>
                )}
              </>
            )}
          </div>
        }
      />
      {note && (
        <p role="status" className="text-sm text-muted-foreground">
          {note}
        </p>
      )}

      {items.length > 0 && (
        <>
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="surface p-4">
              <dt className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground">
                Active reports
              </dt>
              <dd className="display mt-2 text-2xl font-extrabold">{stats.total}</dd>
            </div>
            <div className="surface p-4">
              <dt className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground">
                High / critical
              </dt>
              <dd className="display mt-2 text-2xl font-extrabold text-destructive">
                {stats.highCount}
              </dd>
            </div>
            <div className="surface p-4">
              <dt className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground">
                Avg risk score
              </dt>
              <dd className="display mt-2 text-2xl font-extrabold">
                {stats.avgScore === null ? '—' : `${stats.avgScore} / 100`}
              </dd>
            </div>
            <div className="surface p-4">
              <dt className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground">
                Top category
              </dt>
              <dd className="mt-2 truncate text-base font-semibold">
                {stats.topCategory ? categoryLabel(stats.topCategory) : '—'}
              </dd>
            </div>
          </dl>

          <div className="flex flex-wrap items-center gap-3">
            <div
              role="group"
              aria-label="Filter history by verdict"
              className="flex flex-wrap gap-1.5"
            >
              {FILTER_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFilter(opt.id)}
                  aria-pressed={filter === opt.id}
                  className={cn(
                    'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                    filter === opt.id
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground',
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="ml-auto flex w-full flex-wrap items-center gap-2 sm:w-auto">
              <div className="relative flex-1 sm:w-56">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Search scans…"
                  aria-label="Search scan history"
                  className="h-9 pl-8 text-xs"
                />
              </div>
              <Select
                aria-label="Sort history"
                value={sort}
                onChange={(e) => setSort(e.target.value as SortMode)}
                className="h-9 text-xs"
              >
                <option value="newest">Newest first</option>
                <option value="risk_desc">Highest risk</option>
                <option value="risk_asc">Lowest risk</option>
              </Select>
            </div>
          </div>
        </>
      )}

      {items.length === 0 ? (
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-col items-start gap-5 rounded-lg border border-dashed p-10"
        >
          <span className="grid h-14 w-14 animate-float place-items-center rounded-lg border bg-card text-primary">
            <ScanSearch aria-hidden="true" className="h-6 w-6" />
          </span>
          <p className="text-muted-foreground">
            No scans yet.{' '}
            <Link to="/" className="link-underline text-foreground">
              Check something
            </Link>
            .
          </p>
        </motion.div>
      ) : visible.length === 0 ? (
        <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          No scans match your current search or filter.
        </p>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          <AnimatePresence initial={false}>
            {visible.map((h, i) => {
              const tone = VERDICT_TONE[h.verdict] ?? VERDICT_TONE.inconclusive!;
              return (
                <motion.li
                  key={h.reportId}
                  layout
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0, transition: { delay: i * 0.03 } }}
                  exit={{ opacity: 0, scale: 0.96, x: -20 }}
                  className="spotlight surface surface-hover group relative flex items-center gap-4 p-4"
                >
                  <span
                    className="grid h-12 w-12 shrink-0 place-items-center rounded-lg border font-mono text-sm font-semibold"
                    style={{ color: tone.stroke }}
                  >
                    {h.riskScore === null ? '—' : Math.round(h.riskScore)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <Link
                      to={`/report/${h.reportId}`}
                      className="flex items-center gap-1 truncate font-medium after:absolute after:inset-0"
                    >
                      <span className="truncate">{h.label}</span>
                      <ArrowRight
                        aria-hidden="true"
                        className="h-3.5 w-3.5 shrink-0 -translate-x-1 opacity-0 transition-all duration-300 group-hover:translate-x-0 group-hover:opacity-100"
                      />
                    </Link>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <Badge className={cn(tone.className)}>
                        <tone.Icon aria-hidden="true" className="h-3 w-3" />
                        {tone.label}
                      </Badge>
                      <span>{categoryLabel(h.category)}</span>
                      <span className="flex items-center gap-1">
                        <Clock aria-hidden="true" className="h-3 w-3" />
                        {formatDate(h.createdAt)}
                      </span>
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="relative z-10 hover:bg-destructive/15 hover:text-destructive"
                    aria-label={`Delete ${h.label}`}
                    onClick={() => {
                      void api.deleteReport(h.reportId).catch(() => undefined);
                      removeHistory(h.reportId);
                      setItems(readHistory());
                    }}
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}
      {items.length > 0 && (
        <Link to="/" className={cn(buttonVariants({ variant: 'ghost' }), 'group')}>
          Run another check
          <ArrowRight aria-hidden="true" className="group-hover/btn:translate-x-1" />
        </Link>
      )}
    </section>
  );
}
