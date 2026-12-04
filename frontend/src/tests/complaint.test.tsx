import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ComplaintPanel } from '@/components/cases/ComplaintPanel';
import type { ComplaintPack } from '@/lib/api';
import { renderWithProviders } from './render';

const pack: ComplaintPack = {
  portal: 'https://cybercrime.gov.in',
  helpline: '1930',
  suggestedCategory: {
    category: 'Online Financial Fraud',
    subCategory: 'UPI related fraud',
    basis: 'Detecto category financial.upi',
  },
  fields: [
    { label: 'Category (suggested)', value: 'Online Financial Fraud', needsInput: false },
    { label: 'Amount lost (₹)', value: '[fill in]', needsInput: true },
  ],
  suspects: [
    { type: 'upi', label: 'UPI ID', value: 'refund•••@ybl', masked: true, evidence: ['E1'] },
  ],
  evidence: [],
  checklist: ['Bank or UPI statement showing the transaction.'],
  notes: ['Detecto does not file the complaint for you.'],
  text: 'COMPLAINT DRAFT',
};

afterEach(() => vi.restoreAllMocks());

describe('complaint panel', () => {
  it('asks for evidence first on an empty case, without calling the API', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    renderWithProviders(<ComplaintPanel caseId="c1" evidenceCount={0} />);
    expect(screen.getByText(/Add evidence first/)).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('shows fields to copy, what the victim must fill in, suspects and the portal link', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify(pack), { headers: { 'content-type': 'application/json' } }),
    );
    renderWithProviders(<ComplaintPanel caseId="c1" evidenceCount={1} />);
    expect(await screen.findByText('Amount lost (₹)')).toBeInTheDocument();
    expect(screen.getAllByText('You fill this in')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Copy Amount lost (₹)' })).toBeInTheDocument();
    expect(screen.getByText('refund•••@ybl')).toBeInTheDocument();
    expect(screen.getByText('partly masked')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open cybercrime.gov.in/ })).toHaveAttribute(
      'href',
      'https://cybercrime.gov.in',
    );
    expect(screen.getByRole('link', { name: 'Call 1930' })).toHaveAttribute('href', 'tel:1930');
  });
});
