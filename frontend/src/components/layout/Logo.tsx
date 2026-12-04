import { motion, useReducedMotion } from 'framer-motion';
import { useId } from 'react';
import { cn } from '@/lib/utils';

/*
 * The Detecto mark: the "D" of Detecto drawn as an eye. The D is the eyelid, the emerald ring
 * is the iris and the pupil looks around — Detecto watches for the signs of a scam. On hover
 * the eye blinks and the pupil becomes a check: detect, then verify.
 *
 * Geometry is on a 32-unit grid, shared with public/favicon.svg, the extension icons and the
 * PDF report header. All motion is CSS (.logo-eye in index.css). The resting state is the full
 * mark, so it renders correctly even with animations off.
 */
const MARK_D = 'M8 5.5H15.5C21.8 5.5 26.5 10.2 26.5 16S21.8 26.5 15.5 26.5H8Z';
const MARK_IRIS = { cx: 16.4, cy: 16, r: 5.6 };
const MARK_CHECK = 'M13.7 16.2 15.8 18.3 19.6 14';

export function LogoMark({
  className,
  idle = false,
}: {
  className?: string;
  /** Kept for callers on dark surfaces; the mark reads on every background. */
  inverted?: boolean;
  /** Let the pupil look around every few seconds (used once, in the header). */
  idle?: boolean;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const grad = `logo-grad-${uid}`;
  return (
    <span
      aria-hidden="true"
      className={cn(
        'logo-eye relative inline-block h-9 w-9 shrink-0',
        idle && 'logo-idle',
        className,
      )}
    >
      <svg viewBox="0 0 32 32" className="h-full w-full overflow-visible">
        <defs>
          <linearGradient id={grad} x1="8" y1="5" x2="26" y2="27" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#6ee7b7" />
            <stop offset="0.45" stopColor="#10b981" />
            <stop offset="1" stopColor="#047857" />
          </linearGradient>
        </defs>
        {/* Eyelid: the D */}
        <path
          className="logo-d"
          d={MARK_D}
          fill="none"
          stroke={`url(#${grad})`}
          strokeWidth="3.4"
          strokeLinejoin="round"
          pathLength={1}
        />
        <g className="logo-ball">
          {/* Iris */}
          <circle
            className="logo-iris"
            cx={MARK_IRIS.cx}
            cy={MARK_IRIS.cy}
            r={MARK_IRIS.r}
            fill="none"
            stroke="#10b981"
            strokeWidth="1.6"
          />
          {/* Pupil with a catch-light */}
          <g className="logo-pupil">
            <circle cx={MARK_IRIS.cx} cy={MARK_IRIS.cy} r="2.9" fill="currentColor" />
            <circle
              cx={MARK_IRIS.cx + 1.1}
              cy={MARK_IRIS.cy - 1.1}
              r="0.9"
              className="logo-glint"
            />
          </g>
          {/* Verified: replaces the pupil on hover */}
          <path
            className="logo-check"
            d={MARK_CHECK}
            fill="none"
            stroke="#34d399"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength={1}
          />
        </g>
      </svg>
    </span>
  );
}

const EASE = [0.16, 1, 0.3, 1] as const;

/** Wordmark: mixed-case Detecto with an emerald full stop. Letters rise in on mount. */
export function Wordmark({
  className,
  dotClassName = 'text-primary',
  delay = 0.15,
}: {
  className?: string;
  dotClassName?: string;
  delay?: number;
}) {
  const reduce = useReducedMotion();
  const letters = 'Detecto'.split('');
  return (
    <span
      className={cn(
        'wordmark inline-flex items-baseline text-[24px] font-extrabold leading-none',
        className,
      )}
    >
      <span className="sr-only">Detecto</span>
      <span aria-hidden="true" className="inline-flex overflow-hidden py-[0.08em]">
        {letters.map((l, i) => (
          <motion.span
            key={i}
            className="inline-block"
            initial={reduce ? false : { y: '110%' }}
            animate={{ y: 0 }}
            transition={{ duration: 0.6, delay: delay + i * 0.04, ease: EASE }}
          >
            {l}
          </motion.span>
        ))}
        <motion.span
          className={cn('inline-block', dotClassName)}
          initial={reduce ? false : { scale: 0, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ delay: delay + 0.5, type: 'spring', stiffness: 600, damping: 14 }}
        >
          .
        </motion.span>
      </span>
    </span>
  );
}
