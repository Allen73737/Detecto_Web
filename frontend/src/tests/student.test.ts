import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  charGrams,
  localEstimate,
  studentProbability,
  wordGrams,
  type StudentModel,
} from '@/lib/student';
import fixtures from './fixtures/student_fixtures.json';

const model = JSON.parse(
  readFileSync(resolve(process.cwd(), 'public/models/fraud-student.json'), 'utf8'),
) as StudentModel;

describe('on-device fraud model', () => {
  it('matches the Python reference on every fixture', () => {
    expect(fixtures.length).toBeGreaterThanOrEqual(40);
    for (const f of fixtures)
      expect(Math.abs(studentProbability(model, f.text) - f.p)).toBeLessThan(1e-6);
  });

  it('builds n-grams the way scikit-learn does', () => {
    expect(wordGrams('Pay the FEE now')).toEqual([
      'pay',
      'the',
      'fee',
      'now',
      'pay the',
      'the fee',
      'fee now',
    ]);
    expect(charGrams('a')).toEqual([' a ']);
    expect(charGrams('😀x')).toHaveLength(charGrams('ax').length);
  });

  it('only estimates messages of 4 to 120 words', () => {
    expect(localEstimate(model, 'hi there')).toBeNull();
    expect(localEstimate(model, 'word '.repeat(121))).toBeNull();
    expect(
      localEstimate(model, 'Share your OTP now or your account will be blocked'),
    ).toBeGreaterThan(0);
  });
});
