import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { normaliseBaseUrl, payloadFromContext, reportUrl, submit } from './lib.js';

test('manifest requests minimal permissions', () => {
  const m = JSON.parse(readFileSync(new URL('./manifest.json', import.meta.url), 'utf8'));
  assert.equal(m.manifest_version, 3);
  assert.deepEqual(m.permissions.sort(), ['contextMenus', 'storage']);
  assert.ok(!m.content_scripts, 'no content scripts: the extension never reads pages on its own');
  assert.ok(!m.permissions.includes('tabs') && !m.permissions.includes('history'));
});

test('normaliseBaseUrl rejects unsafe URLs', () => {
  assert.equal(normaliseBaseUrl('http://localhost:4000/'), 'http://localhost:4000');
  assert.equal(normaliseBaseUrl('https://api.detecto.example/v'), 'https://api.detecto.example/v');
  assert.throws(() => normaliseBaseUrl('javascript:alert(1)'));
  assert.throws(() => normaliseBaseUrl('http://example.com'));
  assert.throws(() => normaliseBaseUrl('https://u:p@example.com'));
});

test('payloadFromContext uses only what the user chose', () => {
  assert.equal(payloadFromContext({ selectionText: '  pay the fee ' }, {}), 'pay the fee');
  assert.equal(payloadFromContext({ linkUrl: 'http://x.test/a' }, {}), 'http://x.test/a');
  assert.equal(payloadFromContext({ menuItemId: 'detecto-page' }, { url: 'https://site.test/' }), 'https://site.test/');
  assert.equal(payloadFromContext({ menuItemId: 'detecto-page' }, { url: 'chrome://settings' }), null);
  assert.equal(payloadFromContext({}, {}), null);
});

test('submit posts JSON to the public analyze endpoint', async () => {
  let seen;
  const fake = async (url, init) => {
    seen = { url, init };
    return new Response(JSON.stringify({ scanId: 's1' }), { status: 202 });
  };
  assert.equal(await submit(fake, 'http://localhost:4000', 'hello'), 's1');
  assert.equal(seen.url, 'http://localhost:4000/api/v1/analyze');
  assert.deepEqual(JSON.parse(seen.init.body), { text: 'hello' });
  const failing = async () => new Response(JSON.stringify({ error: { message: 'Fair-use limit' } }), { status: 429 });
  await assert.rejects(submit(failing, 'http://localhost:4000', 'x'), /Fair-use limit/);
  assert.equal(reportUrl('http://localhost:5173/', 'a b'), 'http://localhost:5173/scan/a%20b');
});
