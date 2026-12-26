import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** OpenAPI 3.1 description of the public Detecto API. The Report schema is the generated
 * JSON Schema from the AI service contract (single source of truth). */
const here = dirname(fileURLToPath(import.meta.url));

function contractSchemas(): Record<string, unknown> {
  for (const p of [
    join(here, '../../../ai-service/contract/report.schema.json'),
    join(here, '../../contract/report.schema.json'),
  ]) {
    try {
      const raw = readFileSync(p, 'utf8').replace(/#\/\$defs\//g, '#/components/schemas/');
      return (JSON.parse(raw) as { $defs: Record<string, unknown> }).$defs;
    } catch {
      /* try next */
    }
  }
  return { Report: { type: 'object', description: 'See docs/api.md' } };
}

const err = { $ref: '#/components/schemas/Error' };
const json = (schema: unknown) => ({ 'application/json': { schema } });
const errors = {
  '401': { description: 'Missing/invalid API key', content: json(err) },
  '403': { description: 'Insufficient scope', content: json(err) },
  '429': { description: 'Rate limited', content: json(err) },
};
const analyzeBody = {
  required: true,
  content: {
    'application/json': {
      schema: {
        type: 'object',
        properties: { text: { type: 'string', maxLength: 10000 }, url: { type: 'string' } },
      },
    },
    'multipart/form-data': {
      schema: {
        type: 'object',
        properties: {
          text: { type: 'string' },
          files: { type: 'array', items: { type: 'string', format: 'binary' } },
        },
      },
    },
  },
};

function analyzeOp(kind: string) {
  return {
    post: {
      tags: ['Analyze'],
      summary: `Analyze ${kind}`,
      security: [{ apiKey: [] }],
      parameters: [
        {
          name: 'wait',
          in: 'query',
          schema: { type: 'boolean' },
          description: 'Wait up to 25 s and return the report inline.',
        },
      ],
      requestBody: analyzeBody,
      responses: {
        '200': {
          description: 'Completed (wait=true)',
          content: json({
            type: 'object',
            properties: { report: { $ref: '#/components/schemas/Report' } },
          }),
        },
        '202': {
          description: 'Accepted',
          content: json({ type: 'object', properties: { scanId: { type: 'string' } } }),
        },
        ...errors,
      },
    },
  };
}

export function buildOpenApi(serverUrl: string) {
  return {
    openapi: '3.1.0',
    info: {
      title: 'Detecto API',
      version: '1.0.0',
      description:
        'Multi-modal scam analysis. riskScore is a heuristic 0-100 score, NOT a probability; fraudProbability is a separate calibrated estimate for short messages, and null when it does not apply.',
      license: { name: 'MIT' },
    },
    servers: [{ url: serverUrl }],
    components: {
      securitySchemes: { apiKey: { type: 'apiKey', in: 'header', name: 'X-API-Key' } },
      schemas: {
        Error: {
          type: 'object',
          properties: {
            error: {
              type: 'object',
              properties: {
                code: { type: 'string' },
                message: { type: 'string' },
                requestId: { type: ['string', 'null'] },
              },
            },
          },
        },
        Scan: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            status: {
              type: 'string',
              enum: [
                'queued',
                'recognizing',
                'extracting',
                'analyzing',
                'fusing',
                'reporting',
                'done',
                'failed',
              ],
            },
            stage: { type: 'string' },
            progress: { type: 'number' },
            reportId: { type: ['string', 'null'] },
            error: { type: ['string', 'null'] },
          },
        },
        ...contractSchemas(),
      },
    },
    paths: {
      '/api/v1/analyze/text': analyzeOp('text'),
      '/api/v1/analyze/url': analyzeOp('a URL'),
      '/api/v1/analyze/image': analyzeOp('an image / screenshot'),
      '/api/v1/analyze/qr': analyzeOp('a QR code image'),
      '/api/v1/analyze/email': analyzeOp('an email (.eml)'),
      '/api/v1/analyze/document': analyzeOp('a document (PDF/DOCX/ZIP)'),
      '/api/v1/api/scans/{id}': {
        get: {
          tags: ['Results'],
          summary: 'Scan status',
          security: [{ apiKey: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: {
            '200': { description: 'OK', content: json({ $ref: '#/components/schemas/Scan' }) },
            ...errors,
          },
        },
      },
      '/api/v1/api/reports/{id}': {
        get: {
          tags: ['Results'],
          summary: 'Get report',
          security: [{ apiKey: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: {
            '200': { description: 'OK', content: json({ $ref: '#/components/schemas/Report' }) },
            ...errors,
          },
        },
      },
      '/api/v1/api/history': {
        get: {
          tags: ['Results'],
          summary: 'Reports created with this key',
          security: [{ apiKey: [] }],
          responses: { '200': { description: 'OK' }, ...errors },
        },
      },
      '/api/v1/api/feedback': {
        post: {
          tags: ['Feedback'],
          summary: 'Submit feedback (human review queue)',
          security: [{ apiKey: [] }],
          requestBody: {
            content: json({
              type: 'object',
              required: ['reportId', 'rating'],
              properties: {
                reportId: { type: 'string' },
                rating: { enum: ['correct', 'incorrect', 'unsure'] },
                comment: { type: 'string' },
              },
            }),
          },
          responses: { '201': { description: 'Queued' }, ...errors },
        },
      },
      '/api/v1/reports/{id}/export': {
        get: {
          tags: ['Results'],
          summary: 'Download report as JSON or plain-text summary',
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
            { name: 'format', in: 'query', schema: { enum: ['json', 'txt'], default: 'json' } },
          ],
          responses: { '200': { description: 'Exported report attachment' } },
        },
      },
      '/api/v1/intel/entities': {
        post: {
          tags: ['Intelligence'],
          summary: 'Extract and redact entities (URLs, domains, phones, UPI IDs, wallets)',
          requestBody: {
            content: json({
              type: 'object',
              required: ['text'],
              properties: { text: { type: 'string', minLength: 1, maxLength: 10000 } },
            }),
          },
          responses: { '200': { description: 'Redacted entities list' } },
        },
      },
      '/api/v1/api/domains/{domain}': {
        get: {
          tags: ['Intelligence'],
          summary: 'Domain intelligence',
          security: [{ apiKey: [] }],
          parameters: [{ name: 'domain', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'OK' }, ...errors },
        },
      },
      '/api/v1/investigations': {
        get: {
          tags: ['Investigations'],
          summary: 'List cases',
          security: [{ apiKey: [] }],
          responses: { '200': { description: 'OK' }, ...errors },
        },
        post: {
          tags: ['Investigations'],
          summary: 'Create case',
          security: [{ apiKey: [] }],
          requestBody: {
            content: json({
              type: 'object',
              properties: {
                title: { type: 'string' },
                priority: { enum: ['low', 'medium', 'high', 'urgent'] },
              },
            }),
          },
          responses: { '201': { description: 'Created' }, ...errors },
        },
      },
      '/api/v1/investigations/{id}/evidence': {
        post: {
          tags: ['Investigations'],
          summary: 'Attach a report',
          security: [{ apiKey: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          requestBody: {
            content: json({
              type: 'object',
              properties: { reportId: { type: 'string' }, label: { type: 'string' } },
            }),
          },
          responses: { '201': { description: 'Attached' }, ...errors },
        },
      },
      '/api/v1/investigations/{id}/assistant': {
        post: {
          tags: ['Investigations'],
          summary: 'Run the investigation assistant',
          security: [{ apiKey: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: {
            '200': { description: 'Verified facts, inferences and unresolved questions' },
            ...errors,
          },
        },
      },
    },
    'x-webhooks': {
      description:
        "POST to the key's webhook URL on scan completion with X-Detecto-Signature: sha256=HMAC_SHA256(secret, rawBody).",
    },
  };
}
