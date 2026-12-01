import { useHealth } from '@/hooks/useHealth';
import { cn } from '@/lib/utils';

type Level = 'checking' | 'ok' | 'degraded' | 'offline';

const LEVELS: Record<Level, { label: string; text: string; dot: string }> = {
  checking: { label: 'Checking status', text: 'text-muted-foreground', dot: 'bg-muted-foreground' },
  ok: { label: 'All systems operational', text: 'text-primary', dot: 'bg-primary' },
  degraded: { label: 'Analysis engine unavailable', text: 'text-warning', dot: 'bg-warning' },
  offline: { label: 'Service offline', text: 'text-destructive', dot: 'bg-destructive' },
};

/** Live status driven by the real gateway /health endpoint (text + pulse + color). */
export function StatusIndicator() {
  const { data, isPending, isError } = useHealth();

  const level: Level = isPending
    ? 'checking'
    : isError || !data?.dependencies
      ? 'offline'
      : data.status === 'ok'
        ? 'ok'
        : 'degraded';
  const { label, text, dot } = LEVELS[level];

  const detail = data?.dependencies
    ? `Gateway: up · AI service: ${data.dependencies.aiService.status} · Database: ${data.dependencies.database.status}`
    : level === 'offline'
      ? 'Gateway: unreachable'
      : undefined;

  return (
    <div
      role="status"
      aria-live="polite"
      title={detail}
      className={cn(
        'group flex h-9 items-center gap-2 rounded-[var(--radius)] border border-foreground/20 bg-card px-3 font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] transition-colors duration-500',
        text,
      )}
    >
      <span aria-hidden="true" className="relative flex h-2 w-2">
        {level !== 'checking' && (
          <span className={cn('absolute inset-0 animate-pulse-ring rounded-full', dot)} />
        )}
        <span
          className={cn(
            'relative h-2 w-2 rounded-full',
            dot,
            level === 'checking' && 'animate-pulse',
          )}
        />
      </span>
      <span className="sr-only 2xl:not-sr-only">{label}</span>
      {detail && <span className="sr-only">. {detail}</span>}
    </div>
  );
}
