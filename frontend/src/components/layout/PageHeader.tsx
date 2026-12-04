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
    initial: reduce ? false : { opacity: 0, y: 16 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.7, delay: d, ease: EASE },
  });
  return (
    <header
      className={cn(
        'relative isolate flex flex-col gap-5 border-b border-border pb-7 pt-2 lg:flex-row lg:items-end lg:justify-between',
        className,
      )}
    >
      <div
        aria-hidden="true"
        className="dot-matrix pointer-events-none absolute -top-8 bottom-0 right-0 -z-10 w-1/2 [mask-image:radial-gradient(ellipse_at_75%_50%,#000_5%,transparent_70%)]"
      />
      <div className="max-w-5xl">
        {eyebrow && (
          <motion.p
            {...rise(0)}
            className="mb-5 inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 font-mono text-[11.5px] uppercase tracking-[0.14em] text-muted-foreground"
          >
            <span className="live-dot !h-1.5 !w-1.5" />
            {eyebrow}
          </motion.p>
        )}
        <motion.h1
          id={id}
          {...rise(0.05)}
          className="display text-[clamp(2.6rem,6vw,4.8rem)] font-extrabold leading-[1.02] tracking-[-0.04em]"
        >
          {title}
        </motion.h1>
        {description && (
          <motion.div
            {...rise(0.12)}
            className="mt-3 max-w-3xl text-[15px] leading-relaxed text-muted-foreground sm:text-base"
          >
            {description}
          </motion.div>
        )}
        {children}
      </div>
      <motion.span
        aria-hidden="true"
        initial={reduce ? false : { scaleX: 0 }}
        animate={{ scaleX: 1 }}
        transition={{ duration: 0.9, delay: 0.15, ease: EASE }}
        className="absolute -bottom-px left-0 h-[2px] w-40 origin-left bg-gradient-to-r from-primary to-transparent"
      />
      {actions && (
        <motion.div {...rise(0.18)} className="flex flex-wrap items-center gap-2">
          {actions}
        </motion.div>
      )}
    </header>
  );
}
