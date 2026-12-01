import { motion, useReducedMotion } from 'framer-motion';
import { useEffect, useId, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

/*
 * The Detecto mark: an emerald shield (trust) with a check written into it (the verdict you get
 * after checking). Geometry is on a 32-unit grid and is shared with public/favicon.svg, the
 * extension icons and the PDF report header. All motion is CSS (see .logo-mark in index.css) and
 * every animation ends on the fully drawn mark, so the logo can never render blank.
 */
export const MARK_SHIELD = 'M16 2.5 27 6.6V15.2C27 22 22.5 27.2 16 29.6 9.5 27.2 5 22 5 15.2V6.6Z';
export const MARK_CHECK = 'M10.6 15.8 14.3 19.5 21.6 11.9';

const EASE = [0.16, 1, 0.3, 1] as const;

/**
 * Animated mark. On mount the shield pops in, its rim draws, the check is written and a light
 * scans across. Hovering the surrounding link or button replays it; `idle` repeats the scan
 * every few seconds (used once, in the header).
 */
export function LogoMark({
  className,
  idle = false,
}: {
  className?: string;
  /** Kept for callers on dark surfaces; the mark reads on every background. */
  inverted?: boolean;
  idle?: boolean;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const ref = useRef<HTMLSpanElement>(null);
  const [run, setRun] = useState(0);
  const last = useRef(0);

  useEffect(() => {
    const host = ref.current?.closest('a,button') ?? ref.current;
    const onEnter = () => {
      const now = Date.now();
      if (now - last.current < 1200) return;
      last.current = now;
      setRun((r) => r + 1);
    };
    host?.addEventListener('pointerenter', onEnter);
    return () => host?.removeEventListener('pointerenter', onEnter);
  }, []);

  const fill = `logo-fill-${uid}`;
  const clip = `logo-clip-${uid}`;
  const shine = `logo-shine-${uid}`;
  return (
    <span
      ref={ref}
      aria-hidden="true"
      className={cn(
        'logo-mark relative inline-block h-9 w-9 shrink-0',
        idle && 'logo-idle',
        className,
      )}
    >
      <svg key={run} viewBox="0 0 32 32" className="h-full w-full overflow-visible">
        <defs>
          <linearGradient id={fill} x1="7" y1="3" x2="25" y2="29" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#34d399" />
            <stop offset="0.5" stopColor="#059669" />
            <stop offset="1" stopColor="#064e3b" />
          </linearGradient>
          <linearGradient id={shine} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#fff" stopOpacity="0" />
            <stop offset="0.5" stopColor="#fff" stopOpacity="0.55" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
          <clipPath id={clip}>
            <path d={MARK_SHIELD} />
          </clipPath>
        </defs>
        <path className="logo-shield" d={MARK_SHIELD} fill={`url(#${fill})`} />
        <g clipPath={`url(#${clip})`}>
          <g transform="skewX(-18)">
            <rect
              className="logo-scan"
              x="0"
              y="-4"
              width="9"
              height="40"
              fill={`url(#${shine})`}
            />
          </g>
        </g>
        <path
          className="logo-rim"
          d={MARK_SHIELD}
          fill="none"
          stroke="#a7f3d0"
          strokeOpacity="0.75"
          strokeWidth="1.1"
          strokeLinejoin="round"
          pathLength={1}
        />
        <path
          className="logo-check"
          d={MARK_CHECK}
          fill="none"
          stroke="#fff"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength={1}
        />
      </svg>
    </span>
  );
}

/**
 * Wordmark with an emerald full stop. Letters rise into place on mount and ripple when the
 * surrounding link is hovered.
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
        'display inline-flex items-baseline text-[25px] font-extrabold uppercase leading-none tracking-[0.02em]',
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
