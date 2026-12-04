import { AnimatePresence, motion } from 'framer-motion';
import { Check, X } from 'lucide-react';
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
export function ProgressStages({
  stage,
  progress,
  detail = null,
}: {
  stage: ScanStage;
  progress: number;
  /** What the service is doing right now within the active stage. */
  detail?: string | null;
}) {
  const failed = stage === 'failed';
  const currentIdx = stage === 'done' ? STAGES.length : STAGES.findIndex((s) => s.id === stage);
  const pct = Math.max(4, progress * 100);
  return (
    <div>
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span className="eyebrow">Progress</span>
        <span className="font-mono tabular-nums">{Math.round(progress * 100)}%</span>
      </div>
      <div
        role="progressbar"
        aria-label="Analysis progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress * 100)}
        className="relative mt-2 h-2 overflow-hidden rounded-full bg-secondary"
      >
        <motion.div
          className={cn(
            'relative h-full overflow-hidden rounded-full',
            failed ? 'bg-destructive' : 'bg-primary',
          )}
          initial={false}
          animate={{ width: `${pct}%` }}
          transition={{ type: 'spring', stiffness: 80, damping: 20 }}
        >
          {!failed && (
            <span className="absolute inset-y-0 left-0 w-1/2 animate-shimmer bg-gradient-to-r from-transparent via-white/50 to-transparent" />
          )}
        </motion.div>
      </div>
      <ol className="relative mt-8 space-y-1">
        {STAGES.map((s, i) => {
          const state =
            failed && i === Math.max(0, currentIdx)
              ? 'failed'
              : i < currentIdx
                ? 'done'
                : i === currentIdx
                  ? 'active'
                  : 'pending';
          return (
            <li
              key={s.id}
              className="relative flex items-start gap-4 pb-5 last:pb-0"
              aria-current={state === 'active' ? 'step' : undefined}
            >
              {i < STAGES.length - 1 && (
                <span
                  aria-hidden="true"
                  className="absolute left-[15px] top-9 h-[calc(100%-28px)] w-px bg-border"
                >
                  <motion.span
                    className="block w-px origin-top bg-primary"
                    initial={false}
                    animate={{ height: state === 'done' ? '100%' : '0%' }}
                    transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
                  />
                </span>
              )}
              <span
                aria-hidden="true"
                className={cn(
                  'relative grid h-8 w-8 shrink-0 place-items-center rounded-sm border text-xs font-semibold transition-all duration-500',
                  state === 'done' && 'border-primary bg-primary text-primary-foreground',
                  state === 'active' && 'border-primary text-primary shadow-glow',
                  state === 'failed' && 'border-destructive bg-destructive text-white',
                  state === 'pending' && 'text-muted-foreground',
                )}
              >
                {state === 'active' && (
                  <span className="absolute inset-0 animate-pulse-ring rounded-sm border border-primary" />
                )}
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span
                    key={state}
                    initial={{ scale: 0.3, opacity: 0, rotate: -45 }}
                    animate={{ scale: 1, opacity: 1, rotate: 0 }}
                    transition={{ type: 'spring', stiffness: 400, damping: 18 }}
                    className="grid place-items-center"
                  >
                    {state === 'done' ? (
                      <Check className="h-4 w-4" strokeWidth={3} />
                    ) : state === 'failed' ? (
                      <X className="h-4 w-4" strokeWidth={3} />
                    ) : (
                      i + 1
                    )}
                  </motion.span>
                </AnimatePresence>
              </span>
              <div className="pt-1">
                <p
                  className={cn(
                    'text-[15px] font-medium transition-colors duration-500',
                    state === 'pending' && 'text-muted-foreground',
                  )}
                >
                  {s.label}
                  <span className="sr-only">
                    {' '}
                    ({state === 'done' ? 'complete' : state === 'active' ? 'in progress' : state})
                  </span>
                </p>
                {state === 'active' && detail ? (
                  <p
                    className="text-[13px] font-medium text-primary"
                    role="status"
                    aria-live="polite"
                  >
                    {detail}…
                  </p>
                ) : (
                  <p className="text-[13px] text-muted-foreground">{s.hint}</p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
