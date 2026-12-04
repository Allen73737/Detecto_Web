import { Share2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Scanner } from '@/components/scanner/Scanner';
import { sharedFromQuery, takeSharedFromCache, type SharedContent } from '@/lib/share';

/** Landing page for "Share to Detecto": shows what was shared, ready to check. */
export function Share() {
  const { search } = useLocation();
  const [shared, setShared] = useState<SharedContent | null | undefined>(undefined);

  useEffect(() => {
    let alive = true;
    const fromQuery = sharedFromQuery(search);
    (fromQuery ? Promise.resolve(fromQuery) : takeSharedFromCache().catch(() => null)).then(
      (s) => alive && setShared(s),
    );
    return () => {
      alive = false;
    };
  }, [search]);

  return (
    <section className="mx-auto max-w-4xl space-y-5">
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-lg border bg-background text-primary">
          <Share2 aria-hidden="true" className="h-5 w-5" />
        </span>
        <div>
          <h1 className="display text-3xl font-extrabold tracking-tight">Shared to Detecto</h1>
          <p className="text-sm text-muted-foreground">
            {shared === undefined
              ? 'Loading what you shared…'
              : shared
                ? 'Check that this is what you meant to share, then press Analyze Now. Nothing has been sent yet.'
                : 'Nothing was received. Paste the message or attach the screenshot below.'}
          </p>
        </div>
      </div>
      {shared !== undefined && (
        <Scanner initialText={shared?.text ?? ''} initialFiles={shared?.files ?? []} />
      )}
    </section>
  );
}
