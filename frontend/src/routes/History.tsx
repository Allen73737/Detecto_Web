import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Clock, ScanSearch, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader } from '@/components/layout/PageHeader';
import { VERDICT_TONE } from '@/components/report/severity';
import { Button, buttonVariants } from '@/components/ui/button';
import { Badge } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { categoryLabel, formatDate } from '@/lib/format';
import { clearHistory, readHistory, removeHistory } from '@/lib/session';
import { cn } from '@/lib/utils';

export function History() {
  const [items, setItems] = useState(readHistory);

  return (
    <section aria-labelledby="history-title" className="space-y-8">
      <PageHeader
        id="history-title"
        eyebrow="This browser only"
        title="Your scan history"
        description="Stored only in this browser (localStorage). Reports themselves expire on the server after 24 hours."
        actions={
          items.length > 0 && (
            <Button
              variant="outline"
              onClick={() => {
                clearHistory();
                setItems([]);
              }}
            >
              <Trash2 aria-hidden="true" />
              Delete all history
            </Button>
          )
        }
      />
      {items.length === 0 ? (
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-col items-start gap-5 rounded-3xl border border-dashed p-10"
        >
          <span className="grid h-14 w-14 animate-float place-items-center rounded-2xl border bg-card text-primary">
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
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          <AnimatePresence initial={false}>
            {items.map((h, i) => {
              const tone = VERDICT_TONE[h.verdict] ?? VERDICT_TONE.inconclusive!;
              return (
                <motion.li
                  key={h.reportId}
                  layout
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0, transition: { delay: i * 0.04 } }}
                  exit={{ opacity: 0, scale: 0.96, x: -20 }}
                  className="spotlight group relative flex items-center gap-4 rounded-2xl border bg-card/60 p-4 backdrop-blur transition-colors duration-300 hover:border-primary/30"
                >
                  <span
                    className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border font-mono text-sm font-semibold"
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
