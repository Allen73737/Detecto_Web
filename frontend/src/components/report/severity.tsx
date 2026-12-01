import {
  AlertOctagon,
  AlertTriangle,
  HelpCircle,
  Info,
  ShieldAlert,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react';
import { Badge } from '@/components/ui/primitives';
import { cn } from '@/lib/utils';

type Tone = { label: string; Icon: LucideIcon; className: string; stroke: string };

// Severity is always conveyed by text + icon + colour, never colour alone.
export const VERDICT_TONE: Record<string, Tone> = {
  low: {
    label: 'Low risk',
    Icon: ShieldCheck,
    className: 'text-primary border-primary/50',
    stroke: 'hsl(var(--primary))',
  },
  limited: {
    label: 'Limited risk',
    Icon: Info,
    className: 'text-sky-700 border-sky-700/50 dark:text-sky-400 dark:border-sky-400/50',
    stroke: '#0284c7',
  },
  moderate: {
    label: 'Moderate risk',
    Icon: AlertTriangle,
    className: 'text-warning border-warning/50',
    stroke: 'hsl(var(--warning))',
  },
  high: {
    label: 'High risk',
    Icon: ShieldAlert,
    className:
      'text-orange-600 border-orange-600/50 dark:text-orange-500 dark:border-orange-500/50',
    stroke: '#ea580c',
  },
  critical: {
    label: 'Critical risk',
    Icon: AlertOctagon,
    className: 'text-destructive border-destructive/50',
    stroke: 'hsl(var(--destructive))',
  },
  inconclusive: {
    label: 'Inconclusive',
    Icon: HelpCircle,
    className: 'text-muted-foreground border-muted-foreground/50',
    stroke: 'hsl(var(--muted-foreground))',
  },
};

export const SEVERITY_TONE: Record<string, Tone> = {
  info: { label: 'Info', Icon: Info, className: 'text-muted-foreground border-border', stroke: '' },
  low: {
    label: 'Low',
    Icon: Info,
    className: 'text-sky-700 border-sky-700/40 dark:text-sky-400 dark:border-sky-400/40',
    stroke: '',
  },
  medium: {
    label: 'Medium',
    Icon: AlertTriangle,
    className: 'text-warning border-warning/40',
    stroke: '',
  },
  high: {
    label: 'High',
    Icon: ShieldAlert,
    className:
      'text-orange-600 border-orange-600/40 dark:text-orange-500 dark:border-orange-500/40',
    stroke: '',
  },
  critical: {
    label: 'Critical',
    Icon: AlertOctagon,
    className: 'text-destructive border-destructive/40',
    stroke: '',
  },
};

export function SeverityBadge({ severity }: { severity: string }) {
  const t = SEVERITY_TONE[severity] ?? SEVERITY_TONE.info!;
  return (
    <Badge className={cn('shrink-0', t.className)}>
      <t.Icon aria-hidden="true" className="h-3 w-3" />
      {t.label}
    </Badge>
  );
}
