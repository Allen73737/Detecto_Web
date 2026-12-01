import { motion, useReducedMotion } from 'framer-motion';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * A rubber stamp: double-ruled border, condensed caps, slightly rotated. It thumps onto the page
 * (scales down from above with a small overshoot) when it first appears or scrolls into view.
 */
export function Stamp({
  children,
  className,
  rotate = -6,
  delay = 0,
  inView = false,
}: {
  children: ReactNode;
  className?: string;
  rotate?: number;
  delay?: number;
  /** Animate when scrolled into view instead of on mount. */
  inView?: boolean;
}) {
  const reduce = useReducedMotion();
  const target = { opacity: 1, scale: 1, rotate };
  return (
    <motion.span
      initial={reduce ? false : { opacity: 0, scale: 1.9, rotate: rotate - 8 }}
      {...(inView
        ? { whileInView: target, viewport: { once: true, margin: '-40px' } }
        : { animate: target })}
      transition={{ type: 'spring', stiffness: 520, damping: 22, mass: 0.8, delay }}
      style={reduce ? { rotate } : undefined}
      className={cn(
        'display inline-flex select-none items-center gap-2 rounded-[3px] px-3 py-1.5 text-[15px] font-extrabold uppercase leading-none tracking-[0.06em] shadow-stamp',
        className,
      )}
    >
      {children}
    </motion.span>
  );
}
