import { DEFAULTS, normaliseBaseUrl } from './lib.js';

const api = globalThis.browser ?? globalThis.chrome;
const apiInput = document.getElementById('api');
const webInput = document.getElementById('web');
const status = document.getElementById('status');

const stored = await api.storage.sync.get(DEFAULTS);
apiInput.value = stored.apiBaseUrl;
webInput.value = stored.webAppUrl;

document.getElementById('save').addEventListener('click', async () => {
  try {
    const apiBaseUrl = normaliseBaseUrl(apiInput.value);
    const webAppUrl = normaliseBaseUrl(webInput.value);
    // Ask for host access to the configured server only (requested at user action).
    const granted = await api.permissions.request({ origins: [`${new URL(apiBaseUrl).origin}/*`] });
    if (!granted) throw new Error('Permission to contact the Detecto server was not granted.');
    await api.storage.sync.set({ apiBaseUrl, webAppUrl });
    status.textContent = 'Saved.';
  } catch (err) {
    status.textContent = err.message;
  }
});
