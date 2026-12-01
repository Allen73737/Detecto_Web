import { animate, motion, useInView, useReducedMotion, type HTMLMotionProps } from 'framer-motion';
import * as React from 'react';
import { cn } from '@/lib/utils';

export const EASE = [0.16, 1, 0.3, 1] as const;

/** Fades and lifts its children as they scroll into view (once). */
export function Reveal({
  delay = 0,
  y = 24,
  className,
  children,
  as = 'div',
  ...rest
}: {
  delay?: number;
  y?: number;
  as?: 'div' | 'section' | 'li' | 'article' | 'header';
} & Omit<HTMLMotionProps<'div'>, 'ref'>) {
  const reduce = useReducedMotion();
  const Comp = motion[as] as typeof motion.div;
  return (
    <Comp
      initial={reduce ? false : { opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-60px' }}
      transition={{ duration: 0.7, delay, ease: EASE }}
      className={className}
      {...rest}
    >
      {children}
    </Comp>
  );
}

/** Container that staggers its <StaggerItem> children into view. */
export function Stagger({
  className,
  children,
  stagger = 0.07,
  as = 'div',
  ...rest
}: {
  stagger?: number;
  as?: 'div' | 'ul' | 'ol';
} & Omit<HTMLMotionProps<'div'>, 'ref'>) {
  const Comp = motion[as] as typeof motion.div;
  return (
    <Comp
      initial="hidden"
      whileInView="show"
      viewport={{ once: true, margin: '-40px' }}
      variants={{ hidden: {}, show: { transition: { staggerChildren: stagger } } }}
      className={className}
      {...rest}
    >
      {children}
    </Comp>
  );
}

export const itemVariants = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { duration: 0.55, ease: EASE } },
};

export function StaggerItem({
  as = 'div',
  className,
  children,
  ...rest
}: { as?: 'div' | 'li' } & Omit<HTMLMotionProps<'div'>, 'ref'>) {
  const reduce = useReducedMotion();
  const Comp = motion[as] as typeof motion.div;
  return (
    <Comp variants={reduce ? undefined : itemVariants} className={className} {...rest}>
      {children}
    </Comp>
  );
}

/** Animated number that counts up when it scrolls into view. */
export function CountUp({
  value,
  decimals = 0,
  duration = 1.6,
  suffix = '',
  className,
}: {
  value: number;
  decimals?: number;
  duration?: number;
  suffix?: string;
  className?: string;
}) {
  const ref = React.useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const reduce = useReducedMotion();
  const fmt = (n: number) =>
    n.toLocaleString(undefined, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduce || !inView) {
      if (reduce) el.textContent = fmt(value) + suffix;
      return;
    }
    const controls = animate(0, value, {
      duration,
      ease: EASE,
      onUpdate: (v) => (el.textContent = fmt(v) + suffix),
    });
    return () => controls.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inView, value, reduce]);
  return (
    <span ref={ref} className={cn('tabular-nums', className)}>
      {fmt(reduce ? value : 0) + suffix}
    </span>
  );
}

/** Sets --mx/--my on the element so `.spotlight` can follow the pointer. */
export function trackPointer(e: React.PointerEvent<HTMLElement>) {
  const el = e.currentTarget;
  const r = el.getBoundingClientRect();
  el.style.setProperty('--mx', `${e.clientX - r.left}px`);
  el.style.setProperty('--my', `${e.clientY - r.top}px`);
}

/** Lifts a clickable card on hover, the same lift used across the site (`max` is kept for callers). */
export function Tilt({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
  max?: number;
}) {
  return (
    <div
      onPointerMove={trackPointer}
      className={cn(
        'transition-transform duration-500 ease-out-expo hover:-translate-y-1',
        className,
      )}
    >
      {children}
    </div>
  );
}

/**
 * Declassifies a heading: an ink redaction bar sweeps over each word, then slides away to
 * reveal it.
 */
export function WordReveal({
  text,
  className,
  delay = 0,
  wordClassName,
}: {
  text: string;
  className?: string;
  delay?: number;
  wordClassName?: (word: string, i: number) => string | undefined;
}) {
  const reduce = useReducedMotion();
  const words = text.split(' ');
  return (
    <span className={className}>
      {words.map((w, i) => {
        const d = delay + i * 0.09;
        return (
          <React.Fragment key={i}>
            <span className="relative inline-block">
              <motion.span
                className={cn('inline-block', wordClassName?.(w, i))}
                initial={reduce ? false : { opacity: 0, y: '0.35em', filter: 'blur(10px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                transition={{ duration: 0.9, delay: d, ease: EASE }}
              >
                {w}
              </motion.span>
            </span>
            {i < words.length - 1 && ' '}
          </React.Fragment>
        );
      })}
    </span>
  );
}
