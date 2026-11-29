import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { VERDICT_TONE } from '@/components/report/severity';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { categoryLabel, formatDate } from '@/lib/format';
import { clearHistory, readHistory, removeHistory } from '@/lib/session';
import { cn } from '@/lib/utils';

export function History() {
  const [items, setItems] = useState(readHistory);

  return (
    <section aria-labelledby="history-title" className="mx-auto max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 id="history-title" className="text-2xl font-semibold">
          Your scan history
        </h1>
        {items.length > 0 && (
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
        )}
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        Stored only in this browser (localStorage). Reports themselves expire on the server after 24
        hours.
      </p>
      {items.length === 0 ? (
        <p className="mt-8 text-muted-foreground">
          No scans yet.{' '}
          <Link to="/" className="underline underline-offset-4">
            Check something
          </Link>
          .
        </p>
      ) : (
        <ul className="mt-6 divide-y rounded-lg border">
          {items.map((h) => {
            const tone = VERDICT_TONE[h.verdict] ?? VERDICT_TONE.inconclusive!;
            return (
              <li key={h.reportId} className="flex flex-wrap items-center gap-3 p-3">
                <Badge className={cn(tone.className)}>
                  <tone.Icon aria-hidden="true" className="h-3 w-3" />
                  {tone.label}
                </Badge>
                <Link
                  to={`/report/${h.reportId}`}
                  className="min-w-0 flex-1 truncate font-medium hover:underline"
                >
                  {h.label}
                </Link>
                <span className="text-xs text-muted-foreground">
                  {categoryLabel(h.category)} · {formatDate(h.createdAt)}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Delete ${h.label}`}
                  onClick={() => {
                    void api.deleteReport(h.reportId).catch(() => undefined);
                    removeHistory(h.reportId);
                    setItems(readHistory());
                  }}
                >
                  <Trash2 aria-hidden="true" />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
