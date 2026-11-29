// Detecto Guard background worker. User-initiated only: nothing is read or sent unless the
// user picks "Analyze with Detecto" or uses the popup. No browsing data is collected.
import { DEFAULTS, payloadFromContext, reportUrl, submit } from './lib.js';

const api = globalThis.browser ?? globalThis.chrome;

async function settings() {
  const stored = await api.storage.sync.get(DEFAULTS);
  return { ...DEFAULTS, ...stored };
}

api.runtime.onInstalled.addListener(() => {
  api.contextMenus.create({ id: 'detecto-selection', title: 'Analyze with Detecto', contexts: ['selection'] });
  api.contextMenus.create({ id: 'detecto-link', title: 'Analyze link with Detecto', contexts: ['link'] });
  api.contextMenus.create({ id: 'detecto-page', title: 'Analyze this page address with Detecto', contexts: ['page'] });
});

export async function analyze(text) {
  const { apiBaseUrl, webAppUrl } = await settings();
  const scanId = await submit(fetch, apiBaseUrl, text);
  await api.tabs.create({ url: reportUrl(webAppUrl, scanId) });
  return scanId;
}

api.contextMenus.onClicked.addListener(async (info, tab) => {
  const text = payloadFromContext(info, tab);
  if (!text) return;
  try {
    await analyze(text);
  } catch (err) {
    await api.action.setBadgeText({ text: '!' });
    await api.action.setTitle({ title: `Detecto: ${err.message}` });
  }
});

api.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type !== 'analyze' || typeof msg.text !== 'string') return false;
  analyze(msg.text.slice(0, 10000))
    .then((scanId) => sendResponse({ ok: true, scanId }))
    .catch((err) => sendResponse({ ok: false, error: err.message }));
  return true; // async response
});
