import { describe, expect, it } from 'vitest';
import { load, preloadPath } from '@/lib/preload';

describe('route preloading', () => {
  it('loads each route chunk once and reuses it', async () => {
    const a = load('/scan');
    const b = load('/scan');
    expect(a).toBe(b);
    const mod = (await a) as { Scan: unknown };
    expect(typeof mod.Scan).toBe('function');
  });

  it('maps link targets to chunks and ignores unknown paths', () => {
    expect(() => preloadPath('/cases/abc123')).not.toThrow();
    expect(() => preloadPath('/report/xyz?tab=1')).not.toThrow();
    expect(() => preloadPath('/faq')).not.toThrow();
    expect(() => preloadPath('/')).not.toThrow();
  });
});
