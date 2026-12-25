// Usability study scoring: System Usability Scale (Brooke, 1996) and task success.
// Answers are 1 (strongly disagree) to 5 (strongly agree). Odd items are positive statements
// (score - 1), even items negative (5 - score); the sum times 2.5 gives 0-100.

export interface StudyAnswers {
  sus: number[];
  helpful: number;
  trust: number;
  tasks: Record<string, 'correct' | 'incorrect'>;
}

export function susScore(sus: number[]): number {
  if (sus.length !== 10) throw new Error('SUS needs exactly 10 answers');
  return sus.reduce((total, v, i) => total + (i % 2 === 0 ? v - 1 : 5 - v), 0) * 2.5;
}

function meanCi(xs: number[]): { mean: number; ci95: [number, number] } | null {
  if (xs.length === 0) return null;
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  const sd =
    xs.length > 1 ? Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / (xs.length - 1)) : 0;
  const half = (1.96 * sd) / Math.sqrt(xs.length);
  const r = (v: number) => Math.round(v * 10) / 10;
  return { mean: r(mean), ci95: [r(mean - half), r(mean + half)] };
}

export function summarise(responses: StudyAnswers[]) {
  const sus = meanCi(responses.map((r) => susScore(r.sus)));
  const tasks: Record<string, { correct: number; n: number }> = {};
  for (const r of responses)
    for (const [t, outcome] of Object.entries(r.tasks)) {
      tasks[t] ??= { correct: 0, n: 0 };
      tasks[t].n += 1;
      if (outcome === 'correct') tasks[t].correct += 1;
    }
  return {
    participants: responses.length,
    sus,
    // Bangor et al. (2009): 68 is the average SUS score across many studies
    susVerdict: sus ? (sus.mean >= 68 ? 'above average' : 'below average') : null,
    explanationsHelped: meanCi(responses.map((r) => r.helpful)),
    trust: meanCi(responses.map((r) => r.trust)),
    tasks,
  };
}
