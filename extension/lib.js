// Pure helpers shared by the background worker, popup and tests (no browser APIs here).

export const DEFAULTS = Object.freeze({
  apiBaseUrl: 'http://localhost:4000',
  webAppUrl: 'http://localhost:5173',
});

export const MAX_TEXT = 10000;

/** Accept only http(s) URLs without credentials; returns a normalised origin-based URL. */
export function normaliseBaseUrl(raw) {
  let url;
  try {
    url = new URL(String(raw).trim());
  } catch {
    throw new Error('Enter a full URL, e.g. https://detecto.example');
  }
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Only http and https are allowed.');
  if (url.username || url.password) throw new Error('URLs with credentials are not allowed.');
  if (url.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(url.hostname))
    throw new Error('Use https for non-local servers.');
  return url.origin + url.pathname.replace(/\/+$/, '');
}

/** Builds the text to analyse from a context-menu click. Returns null if nothing usable. */
export function payloadFromContext(info, tab) {
  if (info.selectionText && info.selectionText.trim()) return info.selectionText.trim().slice(0, MAX_TEXT);
  if (info.linkUrl) return info.linkUrl;
  if (info.menuItemId === 'detecto-page' && tab && /^https?:/.test(tab.url || '')) return tab.url;
  return null;
}

export function reportUrl(webAppUrl, scanId) {
  return `${webAppUrl.replace(/\/+$/, '')}/scan/${encodeURIComponent(scanId)}`;
}

export async function submit(fetchImpl, apiBaseUrl, text) {
  const res = await fetchImpl(`${apiBaseUrl}/api/v1/analyze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  const body = await res.json().catch(() => null);
  if (res.status !== 202 || !body?.scanId) {
    throw new Error(body?.error?.message ?? `Detecto returned HTTP ${res.status}`);
  }
  return body.scanId;
}
