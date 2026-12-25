// On-device fraud estimate: the distilled TF-IDF "student" of Detecto's fraud ensemble
// (backend/ai-service/training/train_student.py). Runs in the browser; nothing is sent.
// shortcut: the same logic lives in extension/student.js (no shared build step); both are tested
// against the same Python-generated fixtures, so a drift fails the tests.

export interface StudentPart {
  terms: string[];
  idf: number[];
  coef: number[];
}

export interface StudentModel {
  version: string;
  word: StudentPart;
  char: StudentPart;
  intercept: number;
  calibration: { a: number; b: number };
}

const WORD = /[\p{L}\p{N}_]{2,}/gu;

export function wordGrams(text: string): string[] {
  const toks = text.toLowerCase().match(WORD) ?? [];
  const grams = [...toks];
  for (let i = 0; i + 1 < toks.length; i++) grams.push(`${toks[i]} ${toks[i + 1]}`);
  return grams;
}

export function charGrams(text: string): string[] {
  const grams: string[] = [];
  for (const word of text.toLowerCase().split(/\s+/)) {
    if (!word) continue;
    const w = Array.from(` ${word} `); // code points, like Python strings
    for (let n = 3; n <= 5; n++) {
      let offset = 0;
      grams.push(w.slice(0, n).join(''));
      while (offset + n < w.length) {
        offset += 1;
        grams.push(w.slice(offset, offset + n).join(''));
      }
      if (offset === 0) break; // a short word is counted once
    }
  }
  return grams;
}

const indexes = new WeakMap<StudentPart, Map<string, number>>();

function partMargin(part: StudentPart, grams: string[]): number {
  let index = indexes.get(part);
  if (!index) {
    index = new Map(part.terms.map((t, i) => [t, i]));
    indexes.set(part, index);
  }
  const counts = new Map<number, number>();
  for (const g of grams) {
    const i = index.get(g);
    if (i !== undefined) counts.set(i, (counts.get(i) ?? 0) + 1);
  }
  let norm = 0;
  const x: [number, number][] = [];
  for (const [i, c] of counts) {
    const v = (1 + Math.log(c)) * part.idf[i]!;
    x.push([i, v]);
    norm += v * v;
  }
  norm = Math.sqrt(norm) || 1;
  return x.reduce((sum, [i, v]) => sum + (v / norm) * part.coef[i]!, 0);
}

/** Calibrated fraud probability (0-1) of one message, from the wording alone. */
export function studentProbability(model: StudentModel, text: string): number {
  const margin =
    model.intercept +
    partMargin(model.word, wordGrams(text)) +
    partMargin(model.char, charGrams(text));
  const z = Math.max(-60, Math.min(60, model.calibration.a * margin + model.calibration.b));
  return 1 / (1 + Math.exp(-z));
}

/** The probability, or null outside the 4-120 word range the model is calibrated for. */
export function localEstimate(model: StudentModel, text: string): number | null {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return words < 4 || words > 120 ? null : studentProbability(model, text);
}

let loading: Promise<StudentModel | null> | null = null;

/** Loads /models/fraud-student.json once (about 1 MB, cached by the service worker). */
export function loadStudent(): Promise<StudentModel | null> {
  loading ??= fetch('/models/fraud-student.json')
    .then((r) => (r.ok ? (r.json() as Promise<StudentModel>) : null))
    .catch(() => null);
  return loading;
}
