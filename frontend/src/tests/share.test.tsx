import { screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
import { joinShared, sharedFromQuery, takeSharedFromCache } from '@/lib/share';
import { renderWithProviders } from './render';

/** Minimal Cache Storage stand-in holding what the service worker stores on a POST share. */
function fakeCaches(entries: Record<string, Response>) {
  const store = new Map(Object.entries(entries));
  const deleted: string[] = [];
  const api = {
    open: async () => ({ match: async (k: string) => store.get(k)?.clone() }),
    delete: async (name: string) => {
      deleted.push(name);
      store.clear();
      return true;
    },
  };
  vi.stubGlobal('caches', api);
  return { deleted, store };
}

afterEach(() => vi.unstubAllGlobals());

describe('share to Detecto', () => {
  it('joins title, text and url without repeating the url', () => {
    expect(joinShared('', 'Pay now https://x.test/a', 'https://x.test/a')).toBe(
      'Pay now https://x.test/a',
    );
    expect(joinShared('KYC alert', 'Update today', 'https://x.test')).toBe(
      'KYC alert\nUpdate today\nhttps://x.test',
    );
    expect(sharedFromQuery('?text=hello')).toEqual({ text: 'hello', files: [] });
    expect(sharedFromQuery('?received=1')).toBeNull();
  });

  it('takes shared files from the cache once and deletes them', async () => {
    const meta = {
      at: Date.now(),
      title: '',
      text: 'Look at this',
      url: '',
      files: [{ key: '/__share/file/0', name: 'shot.png', type: 'image/png' }],
    };
    const { deleted } = fakeCaches({
      '/__share/meta': new Response(JSON.stringify(meta)),
      '/__share/file/0': new Response(new Blob(['png-bytes'])),
    });
    const got = await takeSharedFromCache();
    expect(got?.text).toBe('Look at this');
    expect(got?.files[0]?.name).toBe('shot.png');
    expect(got?.files[0]?.type).toBe('image/png');
    expect(deleted).toEqual(['detecto-share']);
    expect(await takeSharedFromCache()).toBeNull();
  });

  it('discards stale shares instead of loading them', async () => {
    fakeCaches({
      '/__share/meta': new Response(
        JSON.stringify({
          at: Date.now() - 60 * 60 * 1000,
          title: '',
          text: 'old',
          url: '',
          files: [],
        }),
      ),
    });
    expect(await takeSharedFromCache()).toBeNull();
  });

  it('prefills the scanner on /share without sending anything', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('offline'));
    renderWithProviders(<App />, { route: '/share?text=Your%20KYC%20expires%20today' });
    const box = await screen.findByLabelText('Text or link to check', {}, { timeout: 15_000 });
    await waitFor(() => expect(box).toHaveValue('Your KYC expires today'), { timeout: 15_000 });
    expect(screen.getByText(/Nothing has been sent yet/)).toBeInTheDocument();
    expect(fetchSpy.mock.calls.some(([u]) => String(u).includes('/analyze'))).toBe(false);
  });
});
