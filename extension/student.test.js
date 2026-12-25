import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { charGrams, localEstimate, studentProbability, wordGrams } from './student.js';

const load = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));
const model = load('./fraud-student.json');
const fixtures = load('./student_fixtures.json');

test('matches the Python reference on every fixture (English, Hindi, emoji)', () => {
  assert.ok(fixtures.length >= 40);
  for (const f of fixtures) {
    const p = studentProbability(model, f.text);
    assert.ok(Math.abs(p - f.p) < 1e-6, `${f.text.slice(0, 40)}: ${p} vs ${f.p}`);
  }
});

test('builds n-grams the way scikit-learn does', () => {
  assert.deepEqual(wordGrams('Pay the FEE now'), ['pay', 'the', 'fee', 'now', 'pay the', 'the fee', 'fee now']);
  assert.deepEqual(charGrams('ab'), [' ab', 'ab ', ' ab ']);
  assert.deepEqual(charGrams('a'), [' a ']); // a short word is counted once
  assert.equal(charGrams('😀x').length, charGrams('ax').length); // code points, not UTF-16 units
});

test('gives no estimate outside 4-120 words and never says safe', () => {
  assert.equal(localEstimate(model, 'hi there'), '');
  const line = localEstimate(model, 'Are we still meeting for lunch tomorrow at noon?');
  assert.ok(!line.replace('not proof it is safe', '').toLowerCase().includes('safe'));
});
