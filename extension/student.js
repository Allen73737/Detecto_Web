// On-device fraud estimate: the distilled TF-IDF "student" of Detecto's fraud ensemble.
// Pure functions, no browser APIs, nothing leaves the device. Must give the same numbers as the
// Python reference (training/train_student.py); student.test.js checks that with fixtures.
// shortcut: the same ~40 lines live in frontend/src/lib/student.ts (no shared build step);
// both are tested against the same fixtures, so a drift fails the tests.

const WORD = /[\p{L}\p{N}_]{2,}/gu;

/** Word 1-2 grams as scikit-learn builds them (lowercase, tokens of 2+ word characters). */
export function wordGrams(text) {
  const toks = text.toLowerCase().match(WORD) ?? [];
  const grams = [...toks];
  for (let i = 0; i + 1 < toks.length; i++) grams.push(`${toks[i]} ${toks[i + 1]}`);
  return grams;
}

/** char_wb 3-5 grams as scikit-learn builds them (each word padded with one space). */
export function charGrams(text) {
  const grams = [];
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

const indexes = new WeakMap();

function partMargin(part, grams) {
  let index = indexes.get(part);
  if (!index) {
    index = new Map(part.terms.map((t, i) => [t, i]));
    indexes.set(part, index);
  }
  const counts = new Map();
  for (const g of grams) {
    const i = index.get(g);
    if (i !== undefined) counts.set(i, (counts.get(i) ?? 0) + 1);
  }
  let norm = 0;
  const x = [];
  for (const [i, c] of counts) {
    const v = (1 + Math.log(c)) * part.idf[i];
    x.push([i, v]);
    norm += v * v;
  }
  norm = Math.sqrt(norm) || 1;
  return x.reduce((sum, [i, v]) => sum + (v / norm) * part.coef[i], 0);
}

/** Calibrated fraud probability (0-1) for one message, from the exported student JSON. */
export function studentProbability(model, text) {
  const margin =
    model.intercept + partMargin(model.word, wordGrams(text)) + partMargin(model.char, charGrams(text));
  const z = Math.max(-60, Math.min(60, model.calibration.a * margin + model.calibration.b));
  return 1 / (1 + Math.exp(-z));
}

/** One line for the user, or '' outside the 4-120 word range the model is calibrated for. */
export function localEstimate(model, text) {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  if (words < 4 || words > 120) return '';
  const pct = Math.round(studentProbability(model, text) * 100);
  return pct >= 50
    ? `On-device estimate: ${pct}% likely fraud from the wording alone. Analyze Now checks links and more.`
    : `On-device estimate: ${pct}% from the wording alone. This is not proof it is safe; Analyze Now checks links and more.`;
}
