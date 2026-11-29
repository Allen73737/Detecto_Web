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
        'spotlight rounded-2xl border bg-card/70 text-card-foreground shadow-card backdrop-blur-sm transition-[border-color,transform,box-shadow] duration-500 ease-out-expo',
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
      className={cn('text-[17px] font-semibold leading-tight tracking-[-0.02em]', className)}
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
        'inline-flex items-center gap-1 rounded-full border bg-background/40 px-2.5 py-0.5 text-[11px] font-medium tracking-wide transition-colors',
        className,
      )}
      {...props}
    />
  );
}

const field =
  'w-full rounded-xl border border-input bg-background/50 text-sm shadow-[inset_0_1px_2px_rgb(0_0_0/0.15)] transition-[border-color,box-shadow,background-color] duration-300 placeholder:text-muted-foreground/70 hover:border-muted-foreground/40 focus-visible:border-primary/60 focus-visible:bg-background/80 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/15 focus-visible:ring-offset-0';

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
      className="inline-flex max-w-full flex-wrap gap-1 rounded-full border bg-card/60 p-1 backdrop-blur"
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
            'relative rounded-full px-4 py-1.5 text-[13px] font-medium transition-colors duration-300',
            value === t.id
              ? 'text-primary-foreground'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {value === t.id && (
            <motion.span
              layoutId={`tab-pill-${group}`}
              transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              className="absolute inset-0 -z-0 rounded-full bg-primary shadow-glow"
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
    <Badge className="border-warning/50 text-warning">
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
      className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
    >
      <AlertCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{msg}</span>
    </motion.p>
  );
}
