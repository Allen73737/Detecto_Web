import { motion, useReducedMotion } from 'framer-motion';
import type { ReactNode } from 'react';
import { EASE } from '@/components/motion';
import { cn } from '@/lib/utils';

/** Left-aligned page intro: eyebrow, display title, description and actions. */
export function PageHeader({
  id,
  eyebrow,
  title,
  description,
  actions,
  className,
  children,
}: {
  id?: string;
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
  children?: ReactNode;
}) {
  const reduce = useReducedMotion();
  const rise = (d: number) => ({
    initial: reduce ? false : { opacity: 0, y: 18, filter: 'blur(6px)' },
    animate: { opacity: 1, y: 0, filter: 'blur(0px)' },
    transition: { duration: 0.7, delay: d, ease: EASE },
  });
  return (
    <header
      className={cn(
        'flex flex-col gap-6 border-b pb-8 lg:flex-row lg:items-end lg:justify-between',
        className,
      )}
    >
      <div className="max-w-3xl">
        {eyebrow && (
          <motion.p {...rise(0)} className="eyebrow mb-4">
            <span className="h-1.5 w-1.5 rounded-full bg-primary shadow-[0_0_12px_hsl(var(--primary))]" />
            {eyebrow}
          </motion.p>
        )}
        <motion.h1
          id={id}
          {...rise(0.05)}
          className="text-[clamp(2.1rem,4.6vw,3.6rem)] font-semibold leading-[1.02] tracking-tightest"
        >
          {title}
        </motion.h1>
        {description && (
          <motion.div
            {...rise(0.12)}
            className="mt-4 max-w-2xl text-[15px] leading-relaxed text-muted-foreground sm:text-base"
          >
            {description}
          </motion.div>
        )}
        {children}
      </div>
      {actions && (
        <motion.div {...rise(0.18)} className="flex flex-wrap items-center gap-2">
          {actions}
        </motion.div>
      )}
    </header>
  );
}
