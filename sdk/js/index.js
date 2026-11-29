// Detecto API client for JavaScript / TypeScript (Node 18+ and browsers). No dependencies.
// Note: riskScore is a heuristic 0-100 score, NOT a probability.

export class DetectoError extends Error {
  constructor(status, code, message, requestId = null) {
    super(`${code}: ${message}`);
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

export class Detecto {
  /** @param {{ apiKey: string, baseUrl?: string, fetch?: typeof fetch }} opts */
  constructor({ apiKey, baseUrl = 'http://localhost:4000', fetch: f = globalThis.fetch }) {
    if (!apiKey) throw new Error('apiKey is required');
    this.apiKey = apiKey;
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.fetch = f;
  }

  async #req(method, path, { json, form, query } = {}) {
    const url = new URL(this.baseUrl + path);
    for (const [k, v] of Object.entries(query ?? {})) url.searchParams.set(k, String(v));
    const headers = { 'X-API-Key': this.apiKey };
    if (json !== undefined) headers['Content-Type'] = 'application/json';
    const res = await this.fetch(url, { method, headers, body: json !== undefined ? JSON.stringify(json) : form });
    const body = res.status === 204 ? null : await res.json().catch(() => null);
    if (!res.ok) {
      const e = body?.error ?? {};
      throw new DetectoError(res.status, e.code ?? 'HTTP_ERROR', e.message ?? `HTTP ${res.status}`, e.requestId ?? null);
    }
    return body;
  }

  async #analyze(kind, init, { wait = true, timeoutMs = 120_000 } = {}) {
    const res = await this.#req('POST', `/api/v1/analyze/${kind}`, { ...init, query: wait ? { wait: 'true' } : {} });
    if (!wait) return res;
    if (res.report) return res.report;
    return this.waitForReport(res.scan.id, timeoutMs);
  }

  analyzeText(text, opts) {
    return this.#analyze('text', { json: { text } }, opts);
  }

  analyzeUrl(url, opts) {
    return this.#analyze('url', { json: { url } }, opts);
  }

  /** @param {Blob} blob @param {string} filename @param {'image'|'qr'|'email'|'document'} kind */
  analyzeFile(blob, filename, kind = 'document', opts) {
    const form = new FormData();
    form.append('files', blob, filename);
    return this.#analyze(kind, { form }, opts);
  }

  getScan(id) {
    return this.#req('GET', `/api/v1/api/scans/${encodeURIComponent(id)}`);
  }

  getReport(id) {
    return this.#req('GET', `/api/v1/api/reports/${encodeURIComponent(id)}`);
  }

  async waitForReport(scanId, timeoutMs = 120_000, intervalMs = 1000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const scan = await this.getScan(scanId);
      if (scan.status === 'done') return this.getReport(scan.reportId);
      if (scan.status === 'failed') throw new DetectoError(500, 'SCAN_FAILED', scan.error ?? 'scan failed');
      await new Promise((r) => setTimeout(r, intervalMs));
    }
    throw new DetectoError(504, 'TIMEOUT', `scan ${scanId} did not finish in time`);
  }

  async history() {
    return (await this.#req('GET', '/api/v1/api/history')).items;
  }

  domain(domain) {
    return this.#req('GET', `/api/v1/api/domains/${encodeURIComponent(domain)}`);
  }

  feedback(reportId, rating, comment = '') {
    return this.#req('POST', '/api/v1/api/feedback', { json: { reportId, rating, comment } });
  }

  createInvestigation(title, priority = 'medium') {
    return this.#req('POST', '/api/v1/investigations', { json: { title, priority } });
  }

  attachEvidence(caseId, reportId, label) {
    return this.#req('POST', `/api/v1/investigations/${encodeURIComponent(caseId)}/evidence`, { json: { reportId, label } });
  }

  runAssistant(caseId) {
    return this.#req('POST', `/api/v1/investigations/${encodeURIComponent(caseId)}/assistant`);
  }
}

/** Verify X-Detecto-Signature in Node: verifyWebhook(secret, rawBodyBuffer, header). */
export async function verifyWebhook(secret, rawBody, signatureHeader) {
  const { createHmac, timingSafeEqual } = await import('node:crypto');
  const expected = Buffer.from('sha256=' + createHmac('sha256', secret).update(rawBody).digest('hex'));
  const got = Buffer.from(String(signatureHeader ?? ''));
  return expected.length === got.length && timingSafeEqual(expected, got);
}
