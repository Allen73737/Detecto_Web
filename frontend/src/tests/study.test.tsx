import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import { Study } from '@/routes/Study';
import { renderWithProviders } from './render';

describe('usability study page', () => {
  it('submits only anonymous choices, scoring tasks against the answer key', async () => {
    const spy = vi.spyOn(api, 'studySubmit').mockResolvedValue({ status: 'recorded' });
    renderWithProviders(<Study />);
    const submit = screen.getByRole('button', { name: /submit anonymously/i });
    expect(submit).toBeDisabled();

    fireEvent.click(screen.getByRole('checkbox'));
    const scam = screen.getAllByLabelText('Scam');
    const notScam = screen.getAllByLabelText('Not a scam');
    fireEvent.click(scam[0]!); // task 1 is a scam: correct
    fireEvent.click(scam[1]!); // task 2 is not a scam: incorrect
    fireEvent.click(notScam[2]!); // task 3 is a scam: incorrect
    fireEvent.click(screen.getByLabelText('medium'));
    fireEvent.click(screen.getByLabelText('phone'));
    for (const group of screen.getAllByRole('group')) {
      const options = group.querySelectorAll<HTMLInputElement>('input[type="radio"]');
      if (options.length === 5) fireEvent.click(options[2]!); // "3" on every 1-5 scale
    }
    await waitFor(() => expect(submit).toBeEnabled());
    fireEvent.click(submit);
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
    expect(spy.mock.calls[0]![0]).toEqual({
      sus: Array(10).fill(3),
      helpful: 3,
      trust: 3,
      tasks: { t1: 'correct', t2: 'incorrect', t3: 'incorrect' },
      experience: 'medium',
      device: 'phone',
    });
    expect(await screen.findByText(/recorded anonymously/)).toBeInTheDocument();
  });
});
