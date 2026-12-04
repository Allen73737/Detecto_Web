import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
import { renderWithProviders } from './render';

// Lazy routes compile on first import; this machine needs more than the default 1 s.
const LAZY = { timeout: 15_000 };

describe('App', () => {
  beforeEach(() => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('offline'));
  });

  it('renders the scanner-first home page', () => {
    renderWithProviders(<App />);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Check Before You Trust.' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Analyze Now/ })).toBeInTheDocument();
    expect(screen.getByLabelText('Text or link to check')).toBeInTheDocument();
  });

  it('shows an honest empty history', () => {
    renderWithProviders(<App />, { route: '/history' });
    expect(screen.getByText(/No scans yet/)).toBeInTheDocument();
  });

  it('labels planned features honestly in the safety suite', async () => {
    renderWithProviders(<App />, { route: '/safety/identity' });
    expect(await screen.findByText(/not built into Detecto/, {}, LAZY)).toBeInTheDocument();
  });

  it('lays out the developer page with sign-in beside the docs and working code tabs', async () => {
    renderWithProviders(<App />, { route: '/developers' });
    expect(await screen.findByText('Sign in to manage API keys', {}, LAZY)).toBeInTheDocument();
    expect(screen.getByText(/curl -X POST/)).toBeInTheDocument();
    screen.getByRole('tab', { name: 'Python' }).click();
    expect(await screen.findByText(/from detecto import Detecto/, {}, LAZY)).toBeInTheDocument();
  });

  it('serves an FAQ that never equates low risk with safe', () => {
    renderWithProviders(<App />, { route: '/faq' });
    expect(screen.getByText('Does “low risk” mean it is safe?')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'FAQ' }).length).toBeGreaterThan(0);
  });

  it('serves the terms of use, linked from the footer', () => {
    renderWithProviders(<App />, { route: '/terms' });
    expect(screen.getByRole('heading', { level: 1, name: 'Terms of use' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Terms' }).length).toBeGreaterThan(0);
  });

  it('shows a not-found page for unknown routes', () => {
    renderWithProviders(<App />, { route: '/nope' });
    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });
});
