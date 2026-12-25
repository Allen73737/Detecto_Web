import { localEstimate } from './student.js';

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

// On-device estimate while typing: the distilled model runs here, nothing is sent.
const local = document.getElementById('local');
let model = null;
let timer = 0;
text.addEventListener('input', () => {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    model ??= await fetch('fraud-student.json').then((r) => r.json()).catch(() => null);
    local.textContent = model ? localEstimate(model, text.value) : '';
  }, 250);
});
