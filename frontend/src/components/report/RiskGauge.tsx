import { animate, motion, useReducedMotion } from 'framer-motion';
import { useEffect, useRef } from 'react';
import { VERDICT_TONE } from './severity';

const EASE = [0.16, 1, 0.3, 1] as const;
const ARC = Math.PI * 80; // length of the 80-radius semicircle

/** Semicircular gauge for the heuristic 0-100 risk score (not a probability). */
export function RiskGauge({ score, verdict }: { score: number | null; verdict: string }) {
  const tone = VERDICT_TONE[verdict] ?? VERDICT_TONE.inconclusive!;
  const reduce = useReducedMotion();
  const numRef = useRef<SVGTextElement>(null);
  const value = score ?? 0;
  const ticks = Array.from({ length: 21 }, (_, i) => i);

  useEffect(() => {
    const el = numRef.current;
    if (!el || score === null) return;
    if (reduce) {
      el.textContent = String(Math.round(value));
      return;
    }
    const c = animate(0, value, {
      duration: 1.6,
      delay: 0.2,
      ease: EASE,
      onUpdate: (v) => (el.textContent = String(Math.round(v))),
    });
    return () => c.stop();
  }, [value, score, reduce]);

  return (
    <figure
      className="flex flex-col items-center"
      aria-label={
        score === null
          ? 'No risk score: inconclusive'
          : `Risk score ${Math.round(value)} out of 100`
      }
    >
      <svg
        viewBox="0 0 220 130"
        className="w-full max-w-[260px] overflow-visible"
        role="img"
        aria-hidden="true"
      >
        <defs>
          <filter id="gauge-glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="5" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        {ticks.map((i) => {
          const a = Math.PI - (i / 20) * Math.PI;
          const r1 = 100;
          const r2 = i % 5 === 0 ? 92 : 96;
          return (
            <line
              key={i}
              x1={110 + r1 * Math.cos(a)}
              y1={112 - r1 * Math.sin(a)}
              x2={110 + r2 * Math.cos(a)}
              y2={112 - r2 * Math.sin(a)}
              stroke="hsl(var(--muted-foreground))"
              strokeOpacity={i / 20 <= value / 100 && score !== null ? 0.9 : 0.3}
              strokeWidth={i % 5 === 0 ? 1.5 : 1}
            />
          );
        })}
        <path
          d="M 30 112 A 80 80 0 0 1 190 112"
          fill="none"
          stroke="hsl(var(--secondary))"
          strokeWidth="14"
          strokeLinecap="round"
        />
        {score !== null && (
          <motion.path
            d="M 30 112 A 80 80 0 0 1 190 112"
            fill="none"
            stroke={tone.stroke}
            strokeWidth="14"
            strokeLinecap="round"
            filter="url(#gauge-glow)"
            strokeDasharray={ARC}
            initial={{ strokeDashoffset: reduce ? ARC * (1 - value / 100) : ARC }}
            animate={{ strokeDashoffset: ARC * (1 - value / 100) }}
            transition={{ duration: 1.6, delay: 0.2, ease: EASE }}
          />
        )}
        <text
          ref={numRef}
          x="110"
          y="100"
          textAnchor="middle"
          className="fill-foreground"
          style={{ fontSize: 46, fontWeight: 600, letterSpacing: '-0.04em' }}
        >
          {score === null ? '—' : reduce ? Math.round(value) : 0}
        </text>
        <text
          x="110"
          y="124"
          textAnchor="middle"
          className="fill-muted-foreground"
          style={{ fontSize: 10, letterSpacing: '0.18em' }}
        >
          RISK SCORE / 100
        </text>
      </svg>
      <figcaption className="mt-2 text-center text-xs text-muted-foreground">
        Heuristic score, not a probability
      </figcaption>
    </figure>
  );
}
