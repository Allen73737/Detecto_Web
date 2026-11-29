import { VERDICT_TONE } from './severity';

/** Semicircular gauge for the heuristic 0-100 risk score (not a probability). */
export function RiskGauge({ score, verdict }: { score: number | null; verdict: string }) {
  const tone = VERDICT_TONE[verdict] ?? VERDICT_TONE.inconclusive!;
  const r = 80;
  const circumference = Math.PI * r;
  const value = score ?? 0;
  const dash = (value / 100) * circumference;
  return (
    <figure
      className="flex flex-col items-center"
      aria-label={
        score === null
          ? 'No risk score: inconclusive'
          : `Risk score ${Math.round(value)} out of 100`
      }
    >
      <svg viewBox="0 0 200 115" className="w-48" role="img" aria-hidden="true">
        <path
          d="M 20 100 A 80 80 0 0 1 180 100"
          fill="none"
          stroke="hsl(var(--secondary))"
          strokeWidth="16"
          strokeLinecap="round"
        />
        {score !== null && (
          <path
            d="M 20 100 A 80 80 0 0 1 180 100"
            fill="none"
            stroke={tone.stroke}
            strokeWidth="16"
            strokeLinecap="round"
            strokeDasharray={`${dash} ${circumference}`}
          />
        )}
        <text
          x="100"
          y="88"
          textAnchor="middle"
          className="fill-foreground"
          style={{ fontSize: 38, fontWeight: 700 }}
        >
          {score === null ? '—' : Math.round(value)}
        </text>
        <text
          x="100"
          y="108"
          textAnchor="middle"
          className="fill-muted-foreground"
          style={{ fontSize: 11 }}
        >
          risk score / 100
        </text>
      </svg>
      <figcaption className="mt-1 text-center text-xs text-muted-foreground">
        Heuristic score, not a probability
      </figcaption>
    </figure>
  );
}
