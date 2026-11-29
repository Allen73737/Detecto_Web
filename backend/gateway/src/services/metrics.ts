/** In-process counters (content-free) exposed to admins and as Prometheus text. */
const counters = new Map<string, number>();
const timings = new Map<string, number[]>();

export const metrics = {
  inc(name: string, by = 1) {
    counters.set(name, (counters.get(name) ?? 0) + by);
  },
  observe(name: string, ms: number) {
    const arr = timings.get(name) ?? [];
    arr.push(ms);
    if (arr.length > 500) arr.shift();
    timings.set(name, arr);
  },
  snapshot() {
    const pct = (arr: number[], p: number) => {
      if (!arr.length) return null;
      const s = [...arr].sort((a, b) => a - b);
      return Math.round(s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]!);
    };
    return {
      counters: Object.fromEntries(counters),
      timings: Object.fromEntries(
        [...timings].map(([k, v]) => [k, { n: v.length, p50: pct(v, 50), p95: pct(v, 95) }]),
      ),
    };
  },
  prometheus(): string {
    const lines: string[] = [];
    for (const [k, v] of counters) lines.push(`detecto_${k.replace(/[^a-z0-9_]/gi, '_')} ${v}`);
    return lines.join('\n') + '\n';
  },
  reset() {
    counters.clear();
    timings.clear();
  },
};
