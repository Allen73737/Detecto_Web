import { PageHeader } from '@/components/layout/PageHeader';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, ExternalLink, Gauge, KeyRound, LogOut, Play, Server } from 'lucide-react';
import { useState } from 'react';
import { LoginForm } from '@/components/LoginForm';
import { Stagger, StaggerItem } from '@/components/motion';
import { CodeBlock } from '@/components/ui/CodeBlock';
import { Button } from '@/components/ui/button';
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ErrorNote,
  Input,
  Select,
  Textarea,
} from '@/components/ui/primitives';
import { setAuth, useAuth } from '@/hooks/useAuth';
import { API_BASE_URL, api } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';

const SCOPES = [
  'analyze',
  'reports:read',
  'history:read',
  'investigations',
  'domains:read',
  'feedback:write',
];

function Keys() {
  const qc = useQueryClient();
  const { data, error } = useQuery({ queryKey: ['keys'], queryFn: api.keys });
  const [name, setName] = useState('');
  const [scopes, setScopes] = useState<string[]>(['analyze', 'reports:read']);
  const [kind, setKind] = useState<'api' | 'extension'>('api');
  const [fresh, setFresh] = useState<string | null>(null);
  const [hook, setHook] = useState<{ id: string; url: string }>({ id: '', url: '' });
  const create = useMutation({
    mutationFn: () => api.createKey(name, scopes, kind),
    onSuccess: (r) => {
      setFresh(r.key);
      void qc.invalidateQueries({ queryKey: ['keys'] });
    },
  });
  const revoke = useMutation({
    mutationFn: api.revokeKey,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['keys'] }),
  });
  const webhook = useMutation({
    mutationFn: () => api.setWebhook(hook.id, hook.url || null),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['keys'] }),
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <KeyRound aria-hidden="true" className="h-4 w-4" />
          Your API keys
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          Keys are shown once; only a hash is stored. Default limit 30 requests/minute per key.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate();
          }}
        >
          <div className="flex flex-wrap gap-2">
            <Input
              aria-label="Key name"
              className="w-56"
              placeholder="key name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Select
              aria-label="Key type"
              value={kind}
              onChange={(e) => setKind(e.target.value as 'api' | 'extension')}
            >
              <option value="api">API key</option>
              <option value="extension">Browser-extension key</option>
            </Select>
            <Button type="submit" disabled={!name.trim()}>
              Create key
            </Button>
          </div>
          <fieldset className="flex flex-wrap gap-3 text-sm">
            <legend className="sr-only">Scopes</legend>
            {SCOPES.map((s) => (
              <label key={s} className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={scopes.includes(s)}
                  onChange={() =>
                    setScopes((p) => (p.includes(s) ? p.filter((x) => x !== s) : [...p, s]))
                  }
                />
                {s}
              </label>
            ))}
          </fieldset>
        </form>
        {fresh && (
          <div role="status" className="rounded-md border border-primary/60 p-3 text-sm">
            <p className="font-medium">Copy your key now — it will not be shown again:</p>
            <div className="mt-1 flex items-center gap-2">
              <code className="break-all">{fresh}</code>
              <Button
                size="icon"
                variant="ghost"
                aria-label="Copy key"
                onClick={() => void navigator.clipboard?.writeText(fresh)}
              >
                <Copy aria-hidden="true" />
              </Button>
            </div>
          </div>
        )}
        <ErrorNote error={error ?? create.error ?? revoke.error ?? webhook.error} />
        <ul className="divide-y rounded border text-sm">
          {data?.items.map((k) => (
            <li key={k.id} className="flex flex-wrap items-center gap-2 p-2">
              <code>{k.prefix}…</code>
              <span className="font-medium">{k.name}</span>
              <Badge>{k.kind}</Badge>
              {k.revoked && <Badge className="border-destructive text-destructive">revoked</Badge>}
              <span className="text-xs text-muted-foreground">
                {k.scopes.join(', ')} · created {formatDate(k.createdAt)}
                {k.webhookUrl ? ` · webhook ${k.webhookUrl}` : ''}
              </span>
              {!k.revoked && (
                <Button
                  size="sm"
                  variant="outline"
                  className="ml-auto"
                  onClick={() => revoke.mutate(k.id)}
                >
                  Revoke
                </Button>
              )}
            </li>
          ))}
          {data?.items.length === 0 && <li className="p-2 text-muted-foreground">No keys yet.</li>}
        </ul>
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            webhook.mutate();
          }}
        >
          <Select
            aria-label="Key for webhook"
            value={hook.id}
            onChange={(e) => setHook({ ...hook, id: e.target.value })}
          >
            <option value="">Choose key…</option>
            {data?.items
              .filter((k) => !k.revoked)
              .map((k) => (
                <option key={k.id} value={k.id}>
                  {k.name}
                </option>
              ))}
          </Select>
          <Input
            aria-label="Webhook URL"
            className="w-72"
            placeholder="https://your-server.example/hook (empty = remove)"
            value={hook.url}
            onChange={(e) => setHook({ ...hook, url: e.target.value })}
          />
          <Button type="submit" variant="secondary" disabled={!hook.id}>
            Set webhook
          </Button>
        </form>
        {webhook.data?.webhookSecret && (
          <p className="text-xs">
            Webhook secret (shown once): <code>{webhook.data.webhookSecret}</code>
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function Playground() {
  const [key, setKey] = useState('');
  const [endpoint, setEndpoint] = useState('/api/v1/analyze/text?wait=true');
  const [body, setBody] = useState(
    '{"text": "Congratulations! You won Rs 50,000. Pay the processing fee to claim."}',
  );
  const run = useMutation({
    mutationFn: async () => {
      const isGet =
        !endpoint.startsWith('/api/v1/analyze') &&
        !endpoint.endsWith('/feedback') &&
        !endpoint.startsWith('/api/v1/investigations');
      const res = await fetch(`${API_BASE_URL}${endpoint}`, {
        method: isGet ? 'GET' : 'POST',
        headers: { 'X-API-Key': key, 'Content-Type': 'application/json' },
        body: isGet ? undefined : body,
      });
      return { status: res.status, body: await res.json().catch(() => null) };
    },
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Playground</CardTitle>
        <p className="text-xs text-muted-foreground">
          Sends a real request with your key. Calls count towards your rate limit.
        </p>
      </CardHeader>
      <CardContent className="space-y-2">
        <Input
          aria-label="API key"
          type="password"
          placeholder="dk_live_…"
          value={key}
          onChange={(e) => setKey(e.target.value)}
        />
        <Select
          aria-label="Endpoint"
          className="w-full"
          value={endpoint}
          onChange={(e) => setEndpoint(e.target.value)}
        >
          <option value="/api/v1/analyze/text?wait=true">
            POST /api/v1/analyze/text?wait=true
          </option>
          <option value="/api/v1/analyze/url?wait=true">POST /api/v1/analyze/url?wait=true</option>
          <option value="/api/v1/api/history">GET /api/v1/api/history</option>
          <option value="/api/v1/api/domains/example.com">
            GET /api/v1/api/domains/example.com
          </option>
          <option value="/api/v1/investigations">POST /api/v1/investigations</option>
        </Select>
        <label htmlFor="pg-body" className="sr-only">
          Request body
        </label>
        <Textarea
          id="pg-body"
          rows={4}
          className="font-mono text-xs"
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
        <Button onClick={() => run.mutate()} disabled={!key || run.isPending}>
          <Play aria-hidden="true" />
          Send
        </Button>
        <ErrorNote error={run.error} />
        {run.data && (
          <pre className="max-h-96 overflow-auto rounded bg-background p-2 text-xs">
            HTTP {run.data.status}
            {'\n'}
            {JSON.stringify(run.data.body, null, 2)}
          </pre>
        )}
      </CardContent>
    </Card>
  );
}

const METHOD_STYLE: Record<string, string> = {
  get: 'border-primary/40 bg-accent text-primary',
  post: 'border-transparent bg-primary text-primary-foreground',
  put: 'border-warning/50 text-warning',
  patch: 'border-warning/50 text-warning',
  delete: 'border-destructive/50 text-destructive',
};

function QuickStart() {
  const base = API_BASE_URL || 'http://localhost:4000';
  return (
    <Card>
      <CardHeader>
        <CardTitle>Quick start</CardTitle>
        <p className="text-sm text-muted-foreground">
          One request, a full explained report back. Authenticate with the{' '}
          <code className="rounded bg-secondary px-1 py-0.5 text-[12.5px]">X-API-Key</code> header.
        </p>
      </CardHeader>
      <CardContent>
        <CodeBlock
          label="Quick start"
          tabs={[
            {
              label: 'cURL',
              code: `curl -X POST "${base}/api/v1/analyze/text?wait=true" \\
  -H "X-API-Key: dk_live_..." \\
  -H "Content-Type: application/json" \\
  -d '{"text":"Your KYC is pending, update at http://kyc-update.example"}'`,
            },
            {
              label: 'Python',
              code: `# SDK in this repository: sdk/python  (pip install ./sdk/python)
from detecto import Detecto

client = Detecto(api_key="dk_live_...", base_url="${base}")
report = client.analyze_text("Your KYC is pending, update now")
print(report["verdict"], report["riskScore"])  # riskScore is not a probability`,
            },
            {
              label: 'JavaScript',
              code: `// SDK in this repository: sdk/js  (npm install ./sdk/js)
import { Detecto } from 'detecto-sdk';

const client = new Detecto({ apiKey: 'dk_live_...', baseUrl: '${base}' });
const report = await client.analyzeText('Your KYC is pending, update now');
console.log(report.verdict, report.riskScore);`,
            },
          ]}
        />
        <p className="mt-4 text-[13px] leading-relaxed text-muted-foreground">
          Webhooks are signed with{' '}
          <code className="rounded bg-secondary px-1 py-0.5 text-[12px]">
            X-Detecto-Signature: sha256=HMAC(secret, body)
          </code>
          ; both SDKs include a verifier.
        </p>
      </CardContent>
    </Card>
  );
}

function Reference() {
  const { data, error, isLoading } = useQuery({ queryKey: ['openapi'], queryFn: api.openapi });
  const ops = data
    ? Object.entries(data.paths).flatMap(([path, o]) =>
        Object.entries(o).map(([method, op]) => ({ method, path, summary: op.summary })),
      )
    : [];
  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-end justify-between gap-3 space-y-0">
        <div className="space-y-1.5">
          <CardTitle>Endpoints</CardTitle>
          <p className="text-sm text-muted-foreground">
            {data?.info.description ?? 'Read from the live OpenAPI 3.1 document.'}
          </p>
        </div>
        <a
          className="link-underline inline-flex items-center gap-1 text-[13px] font-medium text-primary"
          href={`${API_BASE_URL}/api/v1/openapi.json`}
        >
          openapi.json
          <ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />
        </a>
      </CardHeader>
      <CardContent>
        <ErrorNote error={error} />
        {isLoading && <p className="text-sm text-muted-foreground">Loading the API document…</p>}
        {ops.length > 0 && (
          <Stagger as="ul" className="divide-y divide-border overflow-hidden rounded-lg border">
            {ops.map(({ method, path, summary }) => (
              <StaggerItem
                as="li"
                key={method + path}
                className="group flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 transition-colors hover:bg-secondary"
              >
                <span
                  className={cn(
                    'inline-flex w-16 justify-center rounded-md border py-0.5 font-mono text-[11px] font-semibold uppercase',
                    METHOD_STYLE[method] ?? 'border-border',
                  )}
                >
                  {method}
                </span>
                <code className="font-mono text-[13px] transition-colors group-hover:text-primary">
                  {path}
                </code>
                <span className="text-[13px] text-muted-foreground sm:ml-auto">{summary}</span>
              </StaggerItem>
            ))}
          </Stagger>
        )}
      </CardContent>
    </Card>
  );
}

const PERKS = [
  'Free, with fair-use limits (30 requests/minute per key)',
  'Scoped keys: grant only what each integration needs',
  'Signed webhooks when a report is ready',
  'The same engine and explanations as the website',
];

function AccessPanel() {
  const auth = useAuth();
  const { data: me } = useQuery({
    queryKey: ['me', auth?.user.email],
    queryFn: api.me,
    enabled: !!auth,
  });
  return (
    <div className="space-y-4 lg:sticky lg:top-24">
      {auth ? (
        <Card>
          <CardContent className="flex items-center gap-3 p-5">
            <span className="grid h-10 w-10 place-items-center rounded-full bg-accent font-semibold text-primary">
              {auth.user.email.slice(0, 1).toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[12px] text-muted-foreground">Signed in as</p>
              <p className="truncate text-sm font-medium">{auth.user.email}</p>
              {me?.org && (
                <p className="truncate text-[12px] text-muted-foreground">
                  Organisation: <span className="text-foreground">{me.org.name}</span>
                </p>
              )}
            </div>
            <Button size="sm" variant="outline" onClick={() => setAuth(null)}>
              <LogOut aria-hidden="true" />
              Sign out
            </Button>
          </CardContent>
        </Card>
      ) : (
        <LoginForm title="Sign in to manage API keys" allowRegister />
      )}
      <Card>
        <CardContent className="p-5">
          <p className="mb-3 font-mono text-[11.5px] uppercase tracking-[0.14em] text-muted-foreground">
            What you get
          </p>
          <ul className="space-y-2.5">
            {PERKS.map((p) => (
              <li key={p} className="flex gap-2.5 text-[14px] leading-snug">
                <Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                {p}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}

export function Developers() {
  const auth = useAuth();
  const base = API_BASE_URL || 'http://localhost:4000';
  return (
    <section aria-labelledby="dev-title" className="space-y-8">
      <PageHeader
        id="dev-title"
        eyebrow="Developers"
        title={
          <>
            Detecto <span className="accent-word">API</span>
          </>
        }
        description="Free developer access to the same analysis engine, with fair-use limits."
      />
      <dl className="grid gap-3 sm:grid-cols-3">
        {[
          { Icon: Server, k: 'Base URL', v: `${base}/api/v1` },
          { Icon: KeyRound, k: 'Auth', v: 'X-API-Key header' },
          { Icon: Gauge, k: 'Rate limit', v: '30 requests/min per key' },
        ].map(({ Icon, k, v }) => (
          <div key={k} className="surface flex items-center gap-3 p-4">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-accent text-primary">
              <Icon aria-hidden="true" className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <dt className="text-[12px] text-muted-foreground">{k}</dt>
              <dd className="truncate font-mono text-[13px]">{v}</dd>
            </div>
          </div>
        ))}
      </dl>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="min-w-0 space-y-6">
          <QuickStart />
          <Reference />
          {auth && <Keys />}
          <Playground />
        </div>
        <AccessPanel />
      </div>
    </section>
  );
}
