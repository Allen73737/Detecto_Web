const api = globalThis.browser ?? globalThis.chrome;
const text = document.getElementById('text');
const status = document.getElementById('status');
const go = document.getElementById('go');

go.addEventListener('click', async () => {
  const value = text.value.trim();
  if (!value) {
    status.textContent = 'Paste something to check first.';
    return;
  }
  go.disabled = true;
  status.textContent = 'Sending to Detecto…';
  const res = await api.runtime.sendMessage({ type: 'analyze', text: value });
  go.disabled = false;
  status.textContent = res?.ok ? 'Opened the report in a new tab.' : `Could not analyse: ${res?.error ?? 'unknown error'}`;
});
