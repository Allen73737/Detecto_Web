import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { StatusIndicator } from '@/components/layout/StatusIndicator';
import type { GatewayHealthResponse } from '@/lib/types';
import { renderWithProviders } from './render';

function mockHealth(aiStatus: 'up' | 'down') {
  const body: GatewayHealthResponse = {
    status: aiStatus === 'up' ? 'ok' : 'degraded',
    service: 'gateway',
    version: '0.1.0',
    time: new Date().toISOString(),
    uptimeSeconds: 1,
    dependencies: { aiService: { status: aiStatus }, database: { status: 'disabled' } },
  };
  return vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }),
  );
}

describe('StatusIndicator', () => {
  it('calls the real gateway health endpoint and shows operational', async () => {
    const fetchSpy = mockHealth('up');
    renderWithProviders(<StatusIndicator />);
    // First render in the file pays the cold module-load cost on slow machines.
    expect(
      await screen.findByText('All systems operational', undefined, { timeout: 10_000 }),
    ).toBeInTheDocument();
    expect(String(fetchSpy.mock.calls[0]?.[0])).toMatch(/\/health$/);
  });

  it('shows degraded when the AI service is down', async () => {
    mockHealth('down');
    renderWithProviders(<StatusIndicator />);
    expect(await screen.findByText('Analysis engine unavailable')).toBeInTheDocument();
  });

  it('shows offline when the gateway is unreachable', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('offline'));
    renderWithProviders(<StatusIndicator />);
    // useHealth retries once (~1 s backoff) before reporting offline.
    expect(
      await screen.findByText('Service offline', undefined, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.queryByText('All systems operational')).not.toBeInTheDocument();
  });
});
