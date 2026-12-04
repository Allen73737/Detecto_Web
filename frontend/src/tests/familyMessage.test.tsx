import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FamilyMessage } from '@/components/report/FamilyMessage';
import { familyMessage, whatsappLink } from '@/lib/familyMessage';
import type { Report } from '@/lib/types';
import fixture from './fixtures/report.json';

const report = fixture as unknown as Report;

describe('family warning message', () => {
  it('states the verdict, top reasons and one action in plain words', () => {
    const msg = familyMessage(report);
    expect(msg.split('\n')[0]).toMatch(/scam/i);
    expect(msg).toContain('Why:');
    expect((msg.match(/^• /gm) ?? []).length).toBeLessThanOrEqual(3);
    expect(msg).toContain('What to do:');
    expect(msg).toContain('1930');
  });

  it('never includes the checked text, the report link, or a score as a probability', () => {
    const msg = familyMessage(report);
    for (const input of report.inputs) {
      if (input.redactedText && input.redactedText.length > 20)
        expect(msg).not.toContain(input.redactedText.slice(0, 20));
    }
    expect(msg).not.toContain(report.id);
    expect(msg).not.toMatch(/%|probability|\/report\//i);
  });

  it('never calls low-risk content safe', () => {
    const low = familyMessage({ ...report, verdict: 'low', findings: [] });
    expect(low).toMatch(/does not prove it is safe/);
    const safeLines = low.split('\n').filter((l) => /\bsafe\b/i.test(l));
    expect(safeLines.every((l) => l.includes('does not prove'))).toBe(true);
    const unsure = familyMessage({ ...report, verdict: 'inconclusive' });
    expect(unsure).toMatch(/could not be fully checked/);
  });

  it('offers WhatsApp and copy with the same text', () => {
    render(<FamilyMessage report={report} />);
    const link = screen.getByRole('link', { name: /Send on WhatsApp/ });
    const text = familyMessage(report);
    expect(link).toHaveAttribute('href', whatsappLink(text));
    expect(link).toHaveAttribute('rel', 'noreferrer noopener');
    expect(screen.getByLabelText('Message preview')).toHaveTextContent('Checked with Detecto');
    expect(screen.getByRole('button', { name: /Copy message/ })).toBeInTheDocument();
  });
});
