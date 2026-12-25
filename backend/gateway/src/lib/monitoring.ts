// Model monitoring: has the mix of fraud probabilities in real use drifted from release time?
// Population Stability Index over 10 probability bins: PSI = sum((a - e) * ln(a / e)), where e and
// a are the shares of messages in each bin at release (test split) and in recent use.

export const BINS = 10;

export function binOf(p: number): number {
  return Math.min(BINS - 1, Math.max(0, Math.floor(p * BINS)));
}

export function psi(expected: number[], actual: number[]): number {
  const eps = 1e-4; // an empty bin would make ln() infinite
  const te = expected.reduce((s, v) => s + v, 0) || 1;
  const ta = actual.reduce((s, v) => s + v, 0) || 1;
  let total = 0;
  for (let i = 0; i < BINS; i++) {
    const e = Math.max(eps, (expected[i] ?? 0) / te);
    const a = Math.max(eps, (actual[i] ?? 0) / ta);
    total += (a - e) * Math.log(a / e);
  }
  return total;
}

/** Common rule of thumb for PSI. */
export function psiMeaning(value: number): 'stable' | 'moderate shift' | 'large shift' {
  return value < 0.1 ? 'stable' : value < 0.25 ? 'moderate shift' : 'large shift';
}
