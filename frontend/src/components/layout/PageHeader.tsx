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
        'relative flex flex-col gap-5 border-b-2 border-foreground pb-6 lg:flex-row lg:items-end lg:justify-between',
        className,
      )}
    >
      <div className="max-w-5xl">
        {eyebrow && (
          <motion.p {...rise(0)} className="eyebrow mb-4">
            <span className="h-2 w-2 bg-primary" />
            {eyebrow}
          </motion.p>
        )}
        <motion.h1
          id={id}
          {...rise(0.05)}
          className="display text-[clamp(2.6rem,6vw,4.8rem)] font-extrabold uppercase leading-[0.92] tracking-[-0.01em]"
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
        className="absolute -bottom-[2px] left-0 h-[2px] w-40 origin-left bg-primary"
      />
      {actions && (
        <motion.div {...rise(0.18)} className="flex flex-wrap items-center gap-2">
          {actions}
        </motion.div>
      )}
    </header>
  );
}
