import { PageHeader } from '@/components/layout/PageHeader';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, KeyRound, Play } from 'lucide-react';
import { useState } from 'react';
import { LoginForm } from '@/components/LoginForm';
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

const SCOPES = [
  'analyze',
  'reports:read',
  'history:read',
  'investigations',
  'domains:read',
  'feedback:write',
];

function Reference() {
  const { data, error } = useQuery({ queryKey: ['openapi'], queryFn: api.openapi });
  return (
    <Card>
      <CardHeader>
        <CardTitle>API reference</CardTitle>
        <p className="text-xs text-muted-foreground">
          OpenAPI 3.1:{' '}
          <a
            className="text-primary underline"
            href={`${API_BASE_URL}/api/v1/openapi.json`}
          >{`${API_BASE_URL}/api/v1/openapi.json`}</a>
          . Authenticate with the <code>X-API-Key</code> header.
        </p>
      </CardHeader>
      <CardContent>
        <ErrorNote error={error} />
        {data && (
          <>
            <p className="mb-3 text-sm text-muted-foreground">{data.info.description}</p>
            <ul className="space-y-1 font-mono text-xs">
              {Object.entries(data.paths).flatMap(([path, ops]) =>
                Object.entries(ops).map(([method, op]) => (
                  <li key={method + path} className="flex flex-wrap gap-2">
                    <Badge className="w-14 justify-center uppercase">{method}</Badge>
                    <span>{path}</span>
                    <span className="font-sans text-muted-foreground">{op.summary}</span>
                  </li>
                )),
              )}
            </ul>
          </>
        )}
        <h3 className="mb-1 mt-5 text-sm font-semibold">Quick start</h3>
        <pre className="overflow-auto rounded bg-background p-3 text-xs">{`curl -X POST "${API_BASE_URL}/api/v1/analyze/text?wait=true" \\
  -H "X-API-Key: dk_live_..." -H "Content-Type: application/json" \\
  -d '{"text":"Your KYC is pending, update at http://kyc-update.example"}'`}</pre>
        <p className="mt-2 text-xs text-muted-foreground">
          SDKs: <code>sdk/python</code> (pip) and <code>sdk/js</code> (npm) in the repository.
          Webhooks are signed with <code>X-Detecto-Signature: sha256=HMAC(secret, body)</code>.
        </p>
      </CardContent>
    </Card>
  );
}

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

export function Developers() {
  const auth = useAuth();
  return (
    <section aria-labelledby="dev-title" className="space-y-6">
      <PageHeader
        id="dev-title"
        eyebrow="Developers"
        title={
          <>
            Detecto <span className="font-serif font-normal italic text-gradient">API</span>
          </>
        }
        description="Free developer access to the same analysis engine, with fair-use limits."
        actions={
          auth && (
            <Button variant="outline" onClick={() => setAuth(null)}>
              Sign out ({auth.user.email})
            </Button>
          )
        }
      />
      <Reference />
      {auth ? <Keys /> : <LoginForm title="Sign in to manage API keys" allowRegister />}
      <Playground />
    </section>
  );
}
