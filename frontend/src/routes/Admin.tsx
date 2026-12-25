import { motion } from 'framer-motion';
import { PageHeader } from '@/components/layout/PageHeader';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LogOut, RefreshCw } from 'lucide-react';
import { useState, type ReactNode } from 'react';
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
} from '@/components/ui/primitives';
import { setAuth, useAuth } from '@/hooks/useAuth';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';

type Row = Record<string, unknown>;

const MODULES: { id: string; label: string; role: 'analyst' | 'admin' }[] = [
  { id: 'overview', label: 'Overview', role: 'analyst' },
  { id: 'live', label: 'Live threat monitor', role: 'analyst' },
  { id: 'intel', label: 'Threat intel', role: 'analyst' },
  { id: 'cases', label: 'Investigation center', role: 'analyst' },
  { id: 'community', label: 'Community reports', role: 'analyst' },
  { id: 'scamdb', label: 'Scam database', role: 'analyst' },
  { id: 'blacklist', label: 'Blacklist', role: 'analyst' },
  { id: 'feedback', label: 'Feedback & retraining', role: 'analyst' },
  { id: 'models', label: 'Model control', role: 'analyst' },
  { id: 'monitoring', label: 'Model monitoring', role: 'analyst' },
  { id: 'study', label: 'Usability study', role: 'analyst' },
  { id: 'eval', label: 'AI evaluation lab', role: 'analyst' },
  { id: 'datasets', label: 'Dataset lab', role: 'analyst' },
  { id: 'research', label: 'Experiment lab', role: 'analyst' },
  { id: 'fusion', label: 'Fusion monitor', role: 'analyst' },
  { id: 'security', label: 'Security operations', role: 'analyst' },
  { id: 'users', label: 'Users & orgs', role: 'admin' },
  { id: 'keys', label: 'API & extension keys', role: 'admin' },
  { id: 'privacy', label: 'Privacy center', role: 'admin' },
  { id: 'audit', label: 'Audit log', role: 'admin' },
];

function useAdmin<T = Row>(path: string, enabled = true) {
  return useQuery({ queryKey: ['admin', path], queryFn: () => api.admin.get<T>(path), enabled });
}

function Json({ data }: { data: unknown }) {
  return (
    <pre className="max-h-96 overflow-auto rounded bg-background p-2 text-xs">
      {JSON.stringify(data, null, 2)}
    </pre>
  );
}

function Table({
  rows,
  cols,
  actions,
}: {
  rows: Row[];
  cols: string[];
  actions?: (r: Row) => ReactNode;
}) {
  if (!rows.length) return <p className="text-sm text-muted-foreground">Nothing here.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-xs uppercase text-muted-foreground">
          <tr>
            {cols.map((c) => (
              <th key={c} scope="col" className="py-2 pr-3">
                {c}
              </th>
            ))}
            {actions && (
              <th scope="col" className="py-2">
                Actions
              </th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((r, i) => (
            <tr key={String(r.id ?? i)} className="align-top">
              {cols.map((c) => {
                const v = r[c];
                return (
                  <td key={c} className="max-w-xs break-words py-2 pr-3">
                    {typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)
                      ? formatDate(v)
                      : typeof v === 'object' && v !== null
                        ? JSON.stringify(v)
                        : String(v ?? '')}
                  </td>
                );
              })}
              {actions && <td className="py-2">{actions(r)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Section({ title, children, note }: { title: string; children: ReactNode; note?: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function Overview() {
  const { data, error } = useAdmin<{
    services: Row;
    queues: Record<string, number>;
    counts: Record<string, number>;
    trends: { date: string; total: number }[];
  }>('/overview');
  if (error) return <ErrorNote error={error} />;
  if (!data) return <p>Loading…</p>;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        {Object.entries({ ...data.queues, ...data.counts }).map(([k, v]) => (
          <div key={k} className="rounded-md border p-3">
            <p className="text-xs uppercase text-muted-foreground">
              {k.replace(/([A-Z])/g, ' $1')}
            </p>
            <p className="text-2xl font-semibold">{v}</p>
          </div>
        ))}
      </div>
      <Section title="Services">
        <Json data={data.services} />
      </Section>
      <Section title="Scans per day">
        <Table
          rows={data.trends as unknown as Row[]}
          cols={['date', 'total', 'verdicts', 'categories']}
        />
      </Section>
    </div>
  );
}

function ReviewQueue({
  path,
  cols,
  title,
  note,
}: {
  path: string;
  cols: string[];
  title: string;
  note: string;
}) {
  const qc = useQueryClient();
  const [status, setStatus] = useState('pending_review');
  const { data, error } = useAdmin<{ items: Row[] }>(`${path}?status=${status}`);
  const review = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: string }) =>
      api.admin.post(`${path}/${id}/review`, { decision }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }),
  });
  return (
    <Section title={title} note={note}>
      <div className="mb-3">
        <label htmlFor={`${path}-status`} className="sr-only">
          Status
        </label>
        <Select id={`${path}-status`} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="pending_review">Pending review</option>
          <option value="accepted">Accepted</option>
          <option value="rejected">Rejected</option>
        </Select>
      </div>
      <ErrorNote error={error ?? review.error} />
      <Table
        rows={data?.items ?? []}
        cols={cols}
        actions={
          status === 'pending_review'
            ? (r) => (
                <div className="flex gap-1">
                  <Button
                    size="sm"
                    onClick={() => review.mutate({ id: String(r.id), decision: 'accepted' })}
                  >
                    Accept
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => review.mutate({ id: String(r.id), decision: 'rejected' })}
                  >
                    Reject
                  </Button>
                </div>
              )
            : undefined
        }
      />
    </Section>
  );
}

function Blacklist() {
  const qc = useQueryClient();
  const { data, error } = useAdmin<{ items: Row[] }>('/blacklist');
  const [form, setForm] = useState({ type: 'domain', value: '', reason: '' });
  const propose = useMutation({
    mutationFn: () => api.admin.post('/blacklist', form),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }),
  });
  const review = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: string }) =>
      api.admin.post(`/blacklist/${id}/review`, { decision }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }),
  });
  return (
    <Section
      title="Blacklist (two-person review)"
      note="Entries are proposed by one reviewer and must be approved by a different one before they affect analysis."
    >
      <form
        className="mb-4 flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          propose.mutate();
        }}
      >
        <Select
          aria-label="Type"
          value={form.type}
          onChange={(e) => setForm({ ...form, type: e.target.value })}
        >
          {['domain', 'url', 'upi', 'phone', 'email'].map((t) => (
            <option key={t}>{t}</option>
          ))}
        </Select>
        <Input
          aria-label="Value"
          className="w-56"
          placeholder="value"
          value={form.value}
          onChange={(e) => setForm({ ...form, value: e.target.value })}
        />
        <Input
          aria-label="Reason"
          className="w-72"
          placeholder="reason / evidence"
          value={form.reason}
          onChange={(e) => setForm({ ...form, reason: e.target.value })}
        />
        <Button type="submit">Propose</Button>
      </form>
      <ErrorNote error={error ?? propose.error ?? review.error} />
      <Table
        rows={data?.items ?? []}
        cols={['type', 'value', 'reason', 'status', 'proposedBy', 'reviewedBy']}
        actions={(r) =>
          r.status === 'proposed' ? (
            <div className="flex gap-1">
              <Button
                size="sm"
                onClick={() => review.mutate({ id: String(r.id), decision: 'accepted' })}
              >
                Approve
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => review.mutate({ id: String(r.id), decision: 'rejected' })}
              >
                Reject
              </Button>
            </div>
          ) : null
        }
      />
    </Section>
  );
}

function Users() {
  const qc = useQueryClient();
  const { data, error } = useAdmin<{ items: Row[] }>('/users');
  const { data: orgs } = useAdmin<{ items: Row[] }>('/orgs');
  const orgName = new Map((orgs?.items ?? []).map((o) => [String(o.id), String(o.name)]));
  const [form, setForm] = useState({ email: '', password: '', role: 'analyst' });
  const create = useMutation({
    mutationFn: () => api.admin.post('/users', form),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }),
  });
  const patch = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Row }) => api.admin.patch(`/users/${id}`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }),
  });
  return (
    <div className="space-y-4">
      <Section title="Users">
        <form
          className="mb-4 flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate();
          }}
        >
          <Input
            aria-label="Email"
            className="w-56"
            placeholder="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
          <Input
            aria-label="Initial password"
            type="password"
            className="w-48"
            placeholder="initial password (10+)"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
          />
          <Select
            aria-label="Role"
            value={form.role}
            onChange={(e) => setForm({ ...form, role: e.target.value })}
          >
            {['user', 'analyst', 'admin'].map((r) => (
              <option key={r}>{r}</option>
            ))}
          </Select>
          <Button type="submit">Add user</Button>
        </form>
        <ErrorNote error={error ?? create.error ?? patch.error} />
        <Table
          rows={(data?.items ?? []).map((u) => ({
            ...u,
            organisation: u.orgId ? (orgName.get(String(u.orgId)) ?? '—') : '—',
          }))}
          cols={['email', 'role', 'organisation', 'disabled', 'createdAt', 'lastLoginAt']}
          actions={(r) => (
            <div className="flex gap-1">
              <Select
                aria-label="Change organisation"
                value={r.orgId ? String(r.orgId) : ''}
                onChange={(e) =>
                  patch.mutate({ id: String(r.id), body: { orgId: e.target.value || null } })
                }
              >
                <option value="">No organisation</option>
                {(orgs?.items ?? []).map((o) => (
                  <option key={String(o.id)} value={String(o.id)}>
                    {String(o.name)}
                  </option>
                ))}
              </Select>
              <Select
                aria-label="Change role"
                value={String(r.role)}
                onChange={(e) => patch.mutate({ id: String(r.id), body: { role: e.target.value } })}
              >
                {['user', 'analyst', 'admin'].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </Select>
              <Button
                size="sm"
                variant="outline"
                onClick={() => patch.mutate({ id: String(r.id), body: { disabled: !r.disabled } })}
              >
                {r.disabled ? 'Enable' : 'Disable'}
              </Button>
            </div>
          )}
        />
      </Section>
      <Organisations />
    </div>
  );
}

function Organisations() {
  const qc = useQueryClient();
  const { data, error } = useAdmin<{ items: Row[] }>('/orgs');
  const [name, setName] = useState('');
  const done = () => qc.invalidateQueries({ queryKey: ['admin'] });
  const create = useMutation({
    mutationFn: () => api.admin.post('/orgs', { name }),
    onSuccess: () => {
      setName('');
      return done();
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.admin.del(`/orgs/${id}`),
    onSuccess: done,
  });
  return (
    <Section
      title="Organisations"
      note="Members of an organisation share the cases they create. Deleting an organisation removes its members and returns shared cases to their creators."
    >
      <form
        className="mb-4 flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate();
        }}
      >
        <Input
          aria-label="Organisation name"
          className="w-64"
          placeholder="organisation name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <Button type="submit" disabled={name.trim().length < 2}>
          Add organisation
        </Button>
      </form>
      <ErrorNote error={error ?? create.error ?? remove.error} />
      <Table
        rows={data?.items ?? []}
        cols={['name', 'members', 'sharedCases', 'createdAt']}
        actions={(r) => (
          <Button size="sm" variant="outline" onClick={() => remove.mutate(String(r.id))}>
            Delete
          </Button>
        )}
      />
    </Section>
  );
}

function Simple({
  path,
  title,
  note,
  cols,
  pick,
}: {
  path: string;
  title: string;
  note?: string;
  cols?: string[];
  pick?: (d: Row) => Row[];
}) {
  const { data, error } = useAdmin<Row>(path);
  return (
    <Section title={title} note={note}>
      <ErrorNote error={error} />
      {data && (cols && pick ? <Table rows={pick(data)} cols={cols} /> : <Json data={data} />)}
    </Section>
  );
}

interface MonitoringData {
  model: string | null;
  days: number;
  scored: number;
  reference: number[];
  current: number[];
  psi: number | null;
  meaning: string | null;
  uncertainShare: number | null;
  note: string;
}

function Monitoring() {
  const { data, error } = useAdmin<MonitoringData>('/monitoring');
  const share = (xs: number[], i: number) => {
    const t = xs.reduce((a, b) => a + b, 0);
    return t ? (xs[i] ?? 0) / t : 0;
  };
  return (
    <Section
      title="Model monitoring"
      note="Compares the fraud probabilities of recent scans (last 30 days, counts only, never content) with the model's test split at release. A large shift means real messages no longer look like the training data."
    >
      <ErrorNote error={error} />
      {data && (
        <div className="space-y-4 text-sm">
          <p>
            Model {data.model ?? 'not loaded'} · {data.scored} scored messages over {data.days}{' '}
            day(s) · PSI{' '}
            <strong>{data.psi === null ? 'n/a' : `${data.psi} (${data.meaning})`}</strong> ·
            uncertain (0.4 to 0.6):{' '}
            {data.uncertainShare === null ? 'n/a' : `${Math.round(data.uncertainShare * 100)}%`}
          </p>
          <p className="text-xs text-muted-foreground">{data.note}</p>
          <table className="w-full text-xs">
            <caption className="sr-only">Share of messages in each fraud-probability band</caption>
            <thead>
              <tr className="text-left text-muted-foreground">
                <th scope="col">Probability</th>
                <th scope="col">At release</th>
                <th scope="col">Recent</th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: 10 }, (_, i) => (
                <tr key={i}>
                  <td className="font-mono">
                    {(i / 10).toFixed(1)}-{((i + 1) / 10).toFixed(1)}
                  </td>
                  {[data.reference, data.current].map((xs, j) => (
                    <td key={j}>
                      <span className="flex items-center gap-2">
                        <span
                          className={cn(
                            'h-2 rounded-sm',
                            j ? 'bg-primary' : 'bg-muted-foreground/50',
                          )}
                          style={{ width: `${Math.round(share(xs, i) * 120)}px` }}
                        />
                        {Math.round(share(xs, i) * 100)}%
                      </span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

function Module({ id, role }: { id: string; role: string }) {
  const qc = useQueryClient();
  const refresh = useMutation({
    mutationFn: () => api.admin.post('/intel/refresh'),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }),
  });
  const evaluate = useMutation({ mutationFn: () => api.admin.post('/models/evaluate') });
  const purge = useMutation({ mutationFn: () => api.admin.post('/privacy/purge-expired') });
  const keyPatch = useMutation({
    mutationFn: ({ id: kid, body }: { id: string; body: Row }) =>
      api.admin.patch(`/api-keys/${kid}`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }),
  });
  const items = (d: Row) => (d.items as Row[]) ?? [];
  switch (id) {
    case 'overview':
      return <Overview />;
    case 'live':
      return (
        <Simple
          path="/live"
          title="Live threat monitor"
          note="Latest scans: status and size only, never content. Refreshes on revisit."
          cols={['id', 'createdAt', 'status', 'stage', 'files', 'textChars', 'via']}
          pick={items}
        />
      );
    case 'intel':
      return (
        <div className="space-y-4">
          {role === 'admin' && (
            <Button onClick={() => refresh.mutate()} disabled={refresh.isPending}>
              <RefreshCw aria-hidden="true" className={cn(refresh.isPending && 'animate-spin')} />
              Refresh feeds now
            </Button>
          )}
          <ErrorNote error={refresh.error} />
          {refresh.data !== undefined && <Json data={refresh.data} />}
          <Simple
            path="/intel"
            title="Feed status"
            cols={['name', 'entries', 'fetchedAt', 'error', 'licence']}
            pick={(d) => (d.feeds as Row[]) ?? []}
          />
        </div>
      );
    case 'cases':
      return (
        <Simple
          path="/cases"
          title="All investigations"
          cols={['title', 'status', 'priority', 'evidenceCount', 'updatedAt']}
          pick={items}
        />
      );
    case 'community':
      return (
        <ReviewQueue
          path="/community-reports"
          title="Community reports"
          cols={['text', 'url', 'category', 'createdAt', 'reviewedBy']}
          note="Accepted reports become scam-database entries (used by similarity search and the fraud graph). Nothing enters the database without review."
        />
      );
    case 'scamdb':
      return (
        <Simple
          path="/scam-entries"
          title="Scam database (human-reviewed)"
          cols={['text', 'category', 'approvedBy', 'createdAt', 'entities']}
          pick={items}
        />
      );
    case 'blacklist':
      return <Blacklist />;
    case 'feedback':
      return (
        <div className="space-y-4">
          <ReviewQueue
            path="/feedback"
            title="User feedback"
            cols={['rating', 'comment', 'reportVerdict', 'reportCategory', 'createdAt']}
            note="Accepted feedback is exported as a candidate dataset. Retraining is a manual, reviewed step (training/train_text_model.py) — never automatic."
          />
          {role === 'admin' && (
            <a
              className="text-sm text-primary hover:underline"
              href="#"
              onClick={(e) => {
                e.preventDefault();
                void api.admin.get<string>('/feedback/export').then((csv) => {
                  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = 'reviewed-feedback.csv';
                  a.click();
                });
              }}
            >
              Export reviewed feedback (CSV)
            </a>
          )}
        </div>
      );
    case 'models':
      return (
        <Simple
          path="/models"
          title="Model control center"
          note="Deployed text classifier, rule set and fusion version. Models are swapped by retraining and redeploying the AI service."
        />
      );
    case 'monitoring':
      return <Monitoring />;
    case 'study':
      return (
        <Simple
          path="/study"
          title="Usability study"
          note="Anonymous answers from /study: System Usability Scale (0-100, 68 is average) with a 95% confidence interval, task success and explanation ratings."
        />
      );
    case 'eval':
      return (
        <Section
          title="AI evaluation lab"
          note="Re-runs the deployed model on the held-out test split (real computation, not cached)."
        >
          <Button onClick={() => evaluate.mutate()} disabled={evaluate.isPending}>
            {evaluate.isPending ? 'Evaluating…' : 'Run evaluation'}
          </Button>
          <ErrorNote error={evaluate.error} />
          {evaluate.data !== undefined && <Json data={evaluate.data} />}
        </Section>
      );
    case 'datasets':
      return <Simple path="/datasets" title="Dataset lab" />;
    case 'research':
      return (
        <Simple
          path="/experiments"
          title="Experiment lab"
          note="Candidate model comparison from the last training run."
          cols={['model', 'linear', 'fit_seconds', 'validation']}
          pick={(d) => (d.candidates as Row[]) ?? []}
        />
      );
    case 'fusion':
      return (
        <Simple
          path="/fusion"
          title="Fusion monitor"
          note="Current fusion configuration. Verdict distribution is on the Overview tab."
        />
      );
    case 'security':
      return (
        <Simple
          path="/metrics"
          title="Security operations"
          note="Rate-limit hits, failed logins, webhook results and scan timings since the gateway started."
        />
      );
    case 'users':
      return <Users />;
    case 'keys':
      return (
        <Section title="API & extension keys">
          <ErrorNote error={keyPatch.error} />
          <KeysTable
            onToggle={(k) => keyPatch.mutate({ id: String(k.id), body: { revoked: !k.revoked } })}
          />
        </Section>
      );
    case 'privacy':
      return (
        <div className="space-y-4">
          <Simple path="/privacy" title="Privacy center" />
          <Button variant="outline" onClick={() => purge.mutate()}>
            Purge expired data now
          </Button>
          {purge.data !== undefined && <Json data={purge.data} />}
        </div>
      );
    case 'audit':
      return (
        <Simple
          path="/audit"
          title="Audit log"
          cols={['createdAt', 'actor', 'role', 'action', 'target', 'detail']}
          pick={items}
        />
      );
    default:
      return null;
  }
}

function KeysTable({ onToggle }: { onToggle: (k: Row) => void }) {
  const { data, error } = useAdmin<{ items: Row[] }>('/api-keys');
  return (
    <>
      <ErrorNote error={error} />
      <Table
        rows={data?.items ?? []}
        cols={['name', 'prefix', 'kind', 'scopes', 'rateLimitPerMin', 'revoked', 'lastUsedAt']}
        actions={(r) => (
          <Button size="sm" variant="outline" onClick={() => onToggle(r)}>
            {r.revoked ? 'Restore' : 'Revoke'}
          </Button>
        )}
      />
    </>
  );
}

export function Admin() {
  const auth = useAuth();
  const [mod, setMod] = useState('overview');
  if (!auth || !['analyst', 'admin'].includes(auth.user.role))
    return (
      <section className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_420px] lg:gap-16">
        <div className="min-w-0">
          <PageHeader
            className="border-b-0"
            eyebrow="Staff only"
            title={
              <>
                Detecto <span className="accent-word">Command</span>
              </>
            }
            description="The analyst and admin console. Sign in with a staff account."
          />
          <p className="mb-3 mt-8 font-mono text-[11.5px] uppercase tracking-[0.14em] text-muted-foreground">
            Inside the console
          </p>
          <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {MODULES.map((m, i) => (
              <motion.li
                key={m.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.15 + i * 0.03, duration: 0.4 }}
                className="surface flex items-center justify-between gap-2 px-4 py-3 text-[14px]"
              >
                {m.label}
                {m.role === 'admin' && (
                  <span className="rounded-full border border-border px-2 py-0.5 font-mono text-[10.5px] uppercase text-muted-foreground">
                    admin
                  </span>
                )}
              </motion.li>
            ))}
          </ul>
        </div>
        {auth && (
          <p className="text-sm text-destructive lg:col-span-2">
            Your account does not have analyst or admin access.
          </p>
        )}
        <LoginForm title="Staff sign-in" className="lg:sticky lg:top-24" />
      </section>
    );
  const available = MODULES.filter((m) => auth.user.role === 'admin' || m.role === 'analyst');
  return (
    <section className="grid gap-8 lg:grid-cols-[240px_1fr]">
      <nav aria-label="Admin modules" className="surface h-fit space-y-1 p-3 lg:sticky lg:top-28">
        <p className="mb-2 text-xs text-muted-foreground">
          {auth.user.email} · <Badge>{auth.user.role}</Badge>
        </p>
        {available.map((m) => (
          <button
            key={m.id}
            onClick={() => setMod(m.id)}
            aria-current={mod === m.id ? 'page' : undefined}
            className={cn(
              'relative block w-full rounded-lg px-3 py-2 text-left text-sm transition-colors duration-300',
              mod === m.id
                ? 'text-accent-foreground'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {mod === m.id && (
              <motion.span
                layoutId="admin-active"
                className="absolute inset-0 rounded-lg bg-accent"
                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              />
            )}
            <span className="relative">{m.label}</span>
          </button>
        ))}
        <Button variant="ghost" size="sm" onClick={() => setAuth(null)} className="mt-4">
          <LogOut aria-hidden="true" />
          Sign out
        </Button>
      </nav>
      <div>
        <h1 className="mb-6 text-[clamp(1.8rem,3.4vw,2.6rem)] font-semibold tracking-[-0.01em]">
          {MODULES.find((m) => m.id === mod)?.label}
        </h1>
        <motion.div
          key={mod}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
        >
          <Module id={mod} role={auth.user.role} />
        </motion.div>
      </div>
    </section>
  );
}
