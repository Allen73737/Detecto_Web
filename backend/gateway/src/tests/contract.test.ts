import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Report } from '../types/contract.js';
import { fixtureReport } from './helpers.js';

const here = dirname(fileURLToPath(import.meta.url));
const schema = JSON.parse(
  readFileSync(join(here, '../../../ai-service/contract/report.schema.json'), 'utf8'),
) as { $defs: Record<string, { required?: string[]; properties: Record<string, unknown> }> };

describe('report contract (source: Pydantic models in the AI service)', () => {
  it('real AI-service output contains every required field', () => {
    const required = schema.$defs.Report!.required ?? [];
    for (const field of required) expect(fixtureReport).toHaveProperty(field);
    for (const f of schema.$defs.Finding!.required ?? [])
      expect(fixtureReport.findings[0]).toHaveProperty(f);
  });

  it('keeps the four quantities distinct', () => {
    const r: Report = fixtureReport;
    expect(r.fraudProbability).toBeNull();
    expect(typeof r.riskScore).toBe('number');
    expect(['none', 'weak', 'moderate', 'strong']).toContain(r.externalEvidenceStrength);
    expect(r.modelConfidence === null || (r.modelConfidence >= 0 && r.modelConfidence <= 1)).toBe(
      true,
    );
  });
});
