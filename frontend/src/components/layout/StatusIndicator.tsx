import { AlertTriangle, CheckCircle2, Loader2, XCircle } from 'lucide-react';
import { useHealth } from '@/hooks/useHealth';
import { cn } from '@/lib/utils';

type Level = 'checking' | 'ok' | 'degraded' | 'offline';

const LEVELS: Record<Level, { label: string; className: string; Icon: typeof CheckCircle2 }> = {
  checking: { label: 'Checking status', className: 'text-muted-foreground', Icon: Loader2 },
  ok: { label: 'All systems operational', className: 'text-primary', Icon: CheckCircle2 },
  degraded: {
    label: 'Analysis engine unavailable',
    className: 'text-warning',
    Icon: AlertTriangle,
  },
  offline: { label: 'Service offline', className: 'text-destructive', Icon: XCircle },
};

/** Live status driven by the real gateway /health endpoint (text + icon + color). */
export function StatusIndicator() {
  const { data, isPending, isError } = useHealth();

  const level: Level = isPending
    ? 'checking'
    : isError || !data?.dependencies
      ? 'offline'
      : data.status === 'ok'
        ? 'ok'
        : 'degraded';
  const { label, className, Icon } = LEVELS[level];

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
      className={cn('flex items-center gap-1.5 text-xs font-medium', className)}
    >
      <Icon
        aria-hidden="true"
        className={cn('h-3.5 w-3.5', level === 'checking' && 'animate-spin')}
      />
      <span>{label}</span>
      {detail && <span className="sr-only">. {detail}</span>}
    </div>
  );
}
