import { CheckCircle2, Circle, Loader2, XCircle } from 'lucide-react';
import type { ScanStage } from '@/lib/types';
import { cn } from '@/lib/utils';

export const STAGES: { id: ScanStage; label: string; hint: string }[] = [
  { id: 'recognizing', label: 'Recognising content', hint: 'Working out what each input is' },
  { id: 'extracting', label: 'Extracting', hint: 'Reading text, OCR, QR codes, links, metadata' },
  { id: 'analyzing', label: 'Analysing', hint: 'Rules, text model, URL and threat-intel checks' },
  { id: 'fusing', label: 'Combining evidence', hint: 'Fusing signals into a risk assessment' },
  { id: 'reporting', label: 'Writing report', hint: 'Explanations and recommended actions' },
];

/** Real progress from the scan status endpoint; no simulated timers. */
export function ProgressStages({ stage, progress }: { stage: ScanStage; progress: number }) {
  const failed = stage === 'failed';
  const currentIdx = stage === 'done' ? STAGES.length : STAGES.findIndex((s) => s.id === stage);
  return (
    <div>
      <div
        role="progressbar"
        aria-label="Analysis progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress * 100)}
        className="h-2 overflow-hidden rounded-full bg-secondary"
      >
        <div
          className={cn('h-full transition-all', failed ? 'bg-destructive' : 'bg-primary')}
          style={{ width: `${Math.max(4, progress * 100)}%` }}
        />
      </div>
      <ol className="mt-6 space-y-3">
        {STAGES.map((s, i) => {
          const state =
            failed && i === Math.max(0, currentIdx)
              ? 'failed'
              : i < currentIdx
                ? 'done'
                : i === currentIdx
                  ? 'active'
                  : 'pending';
          const Icon =
            state === 'done'
              ? CheckCircle2
              : state === 'active'
                ? Loader2
                : state === 'failed'
                  ? XCircle
                  : Circle;
          return (
            <li
              key={s.id}
              className="flex items-start gap-3"
              aria-current={state === 'active' ? 'step' : undefined}
            >
              <Icon
                aria-hidden="true"
                className={cn(
                  'mt-0.5 h-5 w-5 shrink-0',
                  state === 'done' && 'text-primary',
                  state === 'active' && 'animate-spin text-primary',
                  state === 'failed' && 'text-destructive',
                  state === 'pending' && 'text-muted-foreground',
                )}
              />
              <div>
                <p
                  className={cn(
                    'text-sm font-medium',
                    state === 'pending' && 'text-muted-foreground',
                  )}
                >
                  {s.label}
                  <span className="sr-only">
                    {' '}
                    ({state === 'done' ? 'complete' : state === 'active' ? 'in progress' : state})
                  </span>
                </p>
                <p className="text-xs text-muted-foreground">{s.hint}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
