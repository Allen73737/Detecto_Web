import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  EvidenceTable,
  FindingsList,
  HighlightedText,
  LimitationsPanel,
  QuantitiesPanel,
  VerdictBanner,
} from '@/components/report/ReportParts';
import { RiskGauge } from '@/components/report/RiskGauge';
import type { Report as ReportT } from '@/lib/types';
import { Report } from '@/routes/Report';
import { estimatePassword } from '@/routes/Safety';
import { addHistory, clearHistory, readHistory } from '@/lib/session';
import fixture from './fixtures/report.json';
import { renderWithProviders } from './render';

const report = fixture as unknown as ReportT;

describe('report components (real AI-service output)', () => {
  it('shows verdict with text + icon, never colour alone', () => {
    render(<VerdictBanner report={report} />);
    expect(screen.getByRole('status')).toHaveTextContent('Critical risk');
  });

  it('keeps the four quantities separate and explains fraud probability is unavailable', () => {
    render(<QuantitiesPanel report={report} />);
    expect(screen.getByText('Risk score')).toBeInTheDocument();
    expect(screen.getByText('Model confidence')).toBeInTheDocument();
    expect(screen.getByText('Not available')).toBeInTheDocument();
    expect(screen.getByText(/NOT a 90% chance/)).toBeInTheDocument();
  });

  it('labels the gauge as a non-probability and handles inconclusive', () => {
    const { rerender } = render(<RiskGauge score={94} verdict="critical" />);
    expect(screen.getByLabelText('Risk score 94 out of 100')).toBeInTheDocument();
    expect(screen.getByText('Heuristic score, not a probability')).toBeInTheDocument();
    rerender(<RiskGauge score={null} verdict="inconclusive" />);
    expect(screen.getByLabelText(/inconclusive/)).toBeInTheDocument();
  });

  it('renders findings with severity badges and evidence with kind badges', () => {
    render(<FindingsList report={report} />);
    expect(screen.getAllByRole('listitem').length).toBe(report.findings.length);
    render(<EvidenceTable report={report} />);
    expect(screen.getAllByText('Rule match').length).toBeGreaterThan(0);
  });

  it('highlights spans exactly where the backend placed them', () => {
    render(
      <HighlightedText
        text="please share the OTP now"
        spans={[{ inputId: 'in-1', start: 7, end: 20, label: 'OTP request', weight: 0.45 }]}
      />,
    );
    const mark = document.querySelector('mark')!;
    expect(mark.textContent).toContain('share the OTP');
    expect(mark).toHaveAttribute('title', 'OTP request');
  });

  it('always shows the limitations panel', () => {
    render(<LimitationsPanel report={report} />);
    expect(screen.getByText(/trained on the UCI SMS Spam Collection/)).toBeInTheDocument();
  });

  it('renders the full report page from the gateway', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify(report), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    renderWithProviders(<Report />, { route: '/' });
    expect(
      await screen.findByRole('heading', { name: 'Analysis report' }, { timeout: 15_000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Download PDF/ })).toHaveAttribute(
      'href',
      expect.stringContaining('/pdf'),
    );
    expect(screen.getByText('Data sent to external services')).toBeInTheDocument();
  });
});

describe('local utilities', () => {
  it('estimates password strength locally', () => {
    expect(estimatePassword('password123').score).toBeLessThanOrEqual(1);
    expect(estimatePassword('correct-horse-battery-staple-91').score).toBeGreaterThanOrEqual(3);
  });

  it('keeps history in localStorage and drops expired entries', () => {
    clearHistory();
    addHistory({
      reportId: 'a',
      scanId: 's',
      createdAt: '',
      expiresAt: new Date(Date.now() + 1e6).toISOString(),
      verdict: 'low',
      riskScore: 1,
      category: 'unknown',
      label: 'x',
    });
    addHistory({
      reportId: 'b',
      scanId: 's',
      createdAt: '',
      expiresAt: new Date(Date.now() - 1).toISOString(),
      verdict: 'low',
      riskScore: 1,
      category: 'unknown',
      label: 'y',
    });
    expect(readHistory().map((h) => h.reportId)).toEqual(['a']);
    clearHistory();
    expect(readHistory()).toEqual([]);
  });
});
