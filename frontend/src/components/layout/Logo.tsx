import { motion, useAnimationControls, useReducedMotion, type MotionStyle } from 'framer-motion';
import { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';

/*
 * The Detecto mark: an ink tile holding a "D" whose bowl doubles as a magnifier lens (note the
 * handle), with the signal-green check inside it — "check before you trust". Geometry is on a
 * 32-unit grid and is shared with public/favicon.svg, the extension icons and the PDF report header.
 * Strokes are drawn by animating stroke-dashoffset against a normalised pathLength of 1.
 */
export const MARK_D = 'M8.8 7.5V22.5H14.3A7.5 7.5 0 0 0 14.3 7.5ZM19.7 20.4 23.6 24.3';
export const MARK_CHECK = 'M12.1 15.3 14.3 17.5 18.4 12.9';

const EASE = [0.16, 1, 0.3, 1] as const;
const SWEEP = { duration: 0.9, ease: [0.65, 0, 0.35, 1] } as const;

/**
 * Animated mark. On mount the scanner bar sweeps the tile, the D draws itself and the check is
 * stamped in. Hovering the surrounding link or button replays it. `idle` adds a slow scan sweep
 * every few seconds (used once, in the header). Respects reduced motion.
 */
export function LogoMark({
  className,
  inverted = false,
  idle = false,
}: {
  className?: string;
  /** Tile in the page background colour (for use on ink surfaces such as the footer). */
  inverted?: boolean;
  idle?: boolean;
}) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  const d = useAnimationControls();
  const check = useAnimationControls();
  const scan = useAnimationControls();
  const busy = useRef(false);

  useEffect(() => {
    if (reduce) return;
    let alive = true;
    const sweep = () => {
      scan.set({ y: '-110%', opacity: 1 });
      return scan.start({ y: '260%', opacity: [1, 1, 0], transition: SWEEP });
    };
    const play = async (intro: boolean) => {
      if (busy.current) return;
      busy.current = true;
      void sweep();
      if (!intro) d.set({ strokeDashoffset: 1 });
      await d.start({
        strokeDashoffset: 0,
        transition: { duration: intro ? 0.9 : 0.55, ease: EASE },
      });
      check.set({ strokeDashoffset: 1, scale: 1.7, opacity: 0 });
      await check.start({
        strokeDashoffset: 0,
        scale: 1,
        opacity: 1,
        transition: {
          strokeDashoffset: { duration: 0.3, ease: 'easeOut' },
          scale: { type: 'spring', stiffness: 520, damping: 16 },
          opacity: { duration: 0.08 },
        },
      });
      if (alive) busy.current = false;
    };
    void play(true);

    const host = ref.current?.closest('a,button') ?? ref.current;
    const onEnter = () => void play(false);
    host?.addEventListener('pointerenter', onEnter);
    const timer = idle
      ? window.setInterval(() => {
          if (!busy.current && document.visibilityState === 'visible') void sweep();
        }, 9000)
      : undefined;
    return () => {
      alive = false;
      host?.removeEventListener('pointerenter', onEnter);
      window.clearInterval(timer);
    };
  }, [reduce, idle, d, check, scan]);

  return (
    <span
      ref={ref}
      className={cn(
        'relative grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-[22%] transition-[transform,box-shadow] duration-300 ease-out-expo group-hover:-translate-x-px group-hover:-translate-y-px',
        inverted
          ? 'bg-background text-foreground group-hover:shadow-[2px_2px_0_0_hsl(var(--primary))]'
          : 'bg-foreground text-background group-hover:shadow-[2px_2px_0_0_hsl(var(--primary))]',
        className,
      )}
    >
      {/* Scanner bar */}
      <motion.span
        aria-hidden="true"
        initial={{ y: '-110%', opacity: 0 }}
        animate={scan}
        className="pointer-events-none absolute inset-x-0 top-0 h-[42%] border-b-2 border-[hsl(var(--logo-signal))] bg-gradient-to-b from-transparent to-[hsl(var(--logo-signal)/0.35)]"
        style={
          {
            '--logo-signal': inverted ? 'var(--primary)' : 'var(--signal-on-ink)',
          } as MotionStyle
        }
      />
      <svg viewBox="0 0 32 32" aria-hidden="true" className="relative h-full w-full">
        <motion.path
          d={MARK_D}
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinejoin="miter"
          strokeLinecap="square"
          pathLength={1}
          strokeDasharray="1 1"
          initial={reduce ? false : { strokeDashoffset: 1 }}
          animate={d}
        />
        <motion.path
          d={MARK_CHECK}
          fill="none"
          stroke={inverted ? 'hsl(var(--primary))' : 'hsl(var(--signal-on-ink))'}
          strokeWidth="2.6"
          strokeLinecap="square"
          pathLength={1}
          strokeDasharray="1 1"
          initial={reduce ? false : { strokeDashoffset: 1, opacity: 0 }}
          animate={check}
        />
      </svg>
    </span>
  );
}

/**
 * Condensed uppercase wordmark with a signal-green full stop. Letters rise into place on mount
 * and ripple when the surrounding link is hovered.
 */
export function Wordmark({
  className,
  dotClassName = 'text-primary',
  delay = 0.2,
}: {
  className?: string;
  /** Colour of the full stop; use the on-ink signal colour on dark surfaces. */
  dotClassName?: string;
  delay?: number;
}) {
  const reduce = useReducedMotion();
  const letters = 'Detecto'.split('');
  return (
    <span
      className={cn(
        'display inline-flex items-baseline text-[24px] font-extrabold uppercase leading-none tracking-[0.01em]',
        className,
      )}
    >
      <span className="sr-only">Detecto</span>
      <span aria-hidden="true" className="inline-flex overflow-hidden py-[0.06em]">
        {letters.map((l, i) => (
          <span
            key={i}
            className="inline-block transition-transform duration-300 ease-out-expo group-hover:-translate-y-[0.12em]"
            style={{ transitionDelay: `${i * 28}ms` }}
          >
            <motion.span
              className="inline-block"
              initial={reduce ? false : { y: '110%' }}
              animate={{ y: 0 }}
              transition={{ duration: 0.6, delay: delay + i * 0.045, ease: EASE }}
            >
              {l}
            </motion.span>
          </span>
        ))}
        <motion.span
          className={cn('inline-block', dotClassName)}
          initial={reduce ? false : { scale: 0, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ delay: delay + 0.55, type: 'spring', stiffness: 600, damping: 14 }}
        >
          .
        </motion.span>
      </span>
    </span>
  );
}
