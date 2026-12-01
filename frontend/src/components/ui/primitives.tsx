import { motion } from 'framer-motion';
import { AlertCircle, FlaskConical } from 'lucide-react';
import * as React from 'react';
import { trackPointer } from '@/components/motion';
import { cn } from '@/lib/utils';

export function Card({ className, onPointerMove, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      onPointerMove={(e) => {
        trackPointer(e);
        onPointerMove?.(e);
      }}
      className={cn(
        'spotlight rounded-[var(--radius)] border border-foreground/15 bg-card text-card-foreground transition-[border-color,transform,box-shadow] duration-500 ease-out-expo',
        className,
      )}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex flex-col gap-1.5 p-6 pb-4', className)} {...props} />;
}

export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h2
      className={cn('text-[19px] font-bold uppercase leading-tight tracking-[-0.005em]', className)}
      {...props}
    />
  );
}

export function CardContent({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('p-6 pt-0', className)} {...props} />;
}

export function Badge({ className, ...props }: React.HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-sm border border-foreground/25 bg-transparent px-2 py-0.5 font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] transition-colors',
        className,
      )}
      {...props}
    />
  );
}

const field =
  'w-full rounded-[var(--radius)] border border-input bg-card text-sm transition-[border-color,box-shadow,background-color] duration-300 placeholder:text-muted-foreground/70 hover:border-foreground/50 focus-visible:border-foreground/60 focus-visible:outline-none focus-visible:ring-0 focus-visible:shadow-[0_0_0_4px_hsl(var(--primary)/0.14)] focus-visible:ring-offset-0';

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...props }, ref) => (
  <input ref={ref} className={cn(field, 'h-11 px-4', className)} {...props} />
));
Input.displayName = 'Input';

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea ref={ref} className={cn(field, 'p-4', className)} {...props} />
));
Textarea.displayName = 'Textarea';

export function Label({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn('text-[13px] font-medium', className)} {...props} />;
}

export function Select({ className, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cn(field, 'h-11 w-auto px-3 pr-8', className)} {...props} />;
}

/** Accessible tabs (WAI-ARIA tablist with arrow-key navigation) and a sliding indicator. */
export function Tabs({
  tabs,
  value,
  onChange,
  label,
}: {
  tabs: { id: string; label: string }[];
  value: string;
  onChange: (id: string) => void;
  label: string;
}) {
  const refs = React.useRef<(HTMLButtonElement | null)[]>([]);
  const group = React.useId();
  return (
    <div
      role="tablist"
      aria-label={label}
      className="inline-flex max-w-full flex-wrap gap-0 border-b border-foreground/15"
    >
      {tabs.map((t, i) => (
        <button
          key={t.id}
          ref={(el) => {
            refs.current[i] = el;
          }}
          role="tab"
          id={`tab-${t.id}`}
          aria-selected={value === t.id}
          aria-controls={`panel-${t.id}`}
          tabIndex={value === t.id ? 0 : -1}
          onClick={() => onChange(t.id)}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
            const next = (i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length;
            onChange(tabs[next]!.id);
            refs.current[next]?.focus();
          }}
          className={cn(
            'relative px-4 pb-2.5 pt-1.5 font-mono text-[12px] font-medium uppercase tracking-[0.08em] transition-colors duration-300',
            value === t.id ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {value === t.id && (
            <motion.span
              layoutId={`tab-pill-${group}`}
              transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              className="absolute inset-x-0 -bottom-px h-[3px] bg-primary"
            />
          )}
          <span className="relative">{t.label}</span>
        </button>
      ))}
    </div>
  );
}

export function DemoBadge() {
  return (
    <Badge className="bg-hatch border-warning/60 text-warning">
      <FlaskConical aria-hidden="true" className="h-3 w-3" />
      Demo data
    </Badge>
  );
}

export function ErrorNote({ error }: { error: unknown }) {
  if (!error) return null;
  const msg = error instanceof Error ? error.message : String(error);
  return (
    <motion.p
      role="alert"
      initial={{ opacity: 0, x: -6 }}
      animate={{ opacity: 1, x: [0, -6, 6, -3, 3, 0] }}
      transition={{ duration: 0.45 }}
      className="flex items-start gap-2 rounded-[var(--radius)] border border-destructive/50 border-l-4 border-l-destructive bg-destructive/[0.07] p-3 text-sm text-destructive"
    >
      <AlertCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{msg}</span>
    </motion.p>
  );
}
