import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
import { renderWithProviders } from './render';

describe('App', () => {
  beforeEach(() => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('offline'));
  });

  it('renders the scanner-first home page headline', () => {
    renderWithProviders(<App />);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Check Before You Trust.' }),
    ).toBeInTheDocument();
  });

  it('labels unbuilt features honestly', () => {
    renderWithProviders(<App />, { route: '/history' });
    expect(screen.getByText(/In development/)).toBeInTheDocument();
  });

  it('shows a not-found page for unknown routes', () => {
    renderWithProviders(<App />, { route: '/nope' });
    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });
});
