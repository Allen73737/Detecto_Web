import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, Download, Loader2, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ComplaintPanel } from '@/components/cases/ComplaintPanel';
import { VERDICT_TONE } from '@/components/report/severity';
import { Scanner } from '@/components/scanner/Scanner';
import { Button } from '@/components/ui/button';
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ErrorNote,
  Select,
  Tabs,
  Textarea,
} from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { categoryLabel, formatDate } from '@/lib/format';
import { readHistory } from '@/lib/session';
import type { CaseDetail as Detail } from '@/lib/types';
import { STATUS_LABEL } from './Cases';

function Assistant({
  c,
  onRun,
  running,
  error,
}: {
  c: Detail;
  onRun: () => void;
  running: boolean;
  error: unknown;
}) {
  const a = c.assistant;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={onRun} disabled={running || c.evidence.length === 0}>
          {running ? (
            <Loader2 aria-hidden="true" className="animate-spin" />
          ) : (
            <Bot aria-hidden="true" />
          )}
          {a ? 'Re-run assistant' : 'Run investigation assistant'}
        </Button>
        <p className="text-xs text-muted-foreground">
          Calls Detecto's existing tools (threat feeds, domain registration, DNS/TLS, lookalike
          checks) on the case entities. It does not guess.
        </p>
      </div>
      <ErrorNote error={error} />
      {a && (
        <>
          <p className="text-xs text-muted-foreground">
            Generated {formatDate(a.generatedAt)} · {a.method}
          </p>
          <section>
            <h3 className="mb-2 font-semibold text-primary">Verified facts</h3>
            {a.verifiedFacts.length ? (
              <ul className="space-y-2 text-sm">
                {a.verifiedFacts.map((f, i) => (
                  <li key={i} className="rounded-md border border-primary/30 p-2">
                    {f.statement}{' '}
                    <span className="text-xs text-muted-foreground">— {f.source}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                No externally verified facts were established.
              </p>
            )}
          </section>
          <section>
            <h3 className="mb-2 font-semibold text-sky-400">
              Model inferences (not findings of fact)
            </h3>
            <ul className="space-y-2 text-sm">
              {a.inferences.map((f, i) => (
                <li key={i} className="rounded-md border p-2">
                  <Badge className="mr-2">{f.strength}</Badge>
                  {f.statement}
                  <p className="mt-1 text-xs text-muted-foreground">Basis: {f.basis}</p>
                </li>
              ))}
            </ul>
          </section>
          <section>
            <h3 className="mb-2 font-semibold text-warning">Unresolved questions</h3>
            <ul className="space-y-2 text-sm">
              {a.unresolved.map((f, i) => (
                <li key={i} className="rounded-md border p-2">
                  <p className="font-medium">{f.question}</p>
                  <p className="text-xs text-muted-foreground">{f.why}</p>
                </li>
              ))}
            </ul>
          </section>
          <details className="rounded-md border p-2 text-xs">
            <summary className="cursor-pointer">Tool calls ({a.toolCalls.length})</summary>
            <ul className="mt-2 space-y-1 font-mono">
              {a.toolCalls.map((t, i) => (
                <li key={i}>
                  {t.tool}({t.input}) → {t.outcome} · {t.durationMs} ms
                </li>
              ))}
            </ul>
          </details>
          <p className="text-xs text-muted-foreground">{a.disclaimer}</p>
        </>
      )}
    </div>
  );
}

export function CaseDetail() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [tab, setTab] = useState('evidence');
  const [note, setNote] = useState('');
  const { data: c, error } = useQuery({ queryKey: ['case', id], queryFn: () => api.case(id) });
  const set = (d: Detail) => qc.setQueryData(['case', id], d);

  const assistant = useMutation({ mutationFn: () => api.runAssistant(id), onSuccess: set });
  const update = useMutation({
    mutationFn: (b: Parameters<typeof api.updateCase>[1]) => api.updateCase(id, b),
    onSuccess: set,
  });
  const addNote = useMutation({
    mutationFn: () => api.addNote(id, note),
    onSuccess: (d) => {
      set(d);
      setNote('');
    },
  });
  const attach = useMutation({
    mutationFn: (rid: string) => api.attachEvidence(id, rid),
    onSuccess: set,
  });
  const remove = useMutation({
    mutationFn: (evId: string) => api.removeEvidence(id, evId),
    onSuccess: set,
  });

  if (error) return <ErrorNote error={error} />;
  if (!c) return <p className="text-muted-foreground">Loading case…</p>;
  const attachable = readHistory().filter(
    (h) => !c.evidence.some((e) => e.reportId === h.reportId),
  );

  async function exportMd() {
    const md = await api.exportCase(id);
    const url = URL.createObjectURL(new Blob([md], { type: 'text/markdown' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `detecto-case-${id.slice(0, 8)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <article className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b pb-8">
        <div>
          <p className="eyebrow">
            <Link to="/cases" className="hover:text-foreground">
              Investigations
            </Link>{' '}
            / Case {c.id.slice(0, 8)}
          </p>
          <h1 className="mt-3 text-[clamp(2rem,4.2vw,3.2rem)] font-semibold leading-[1.02] tracking-[-0.01em]">
            {c.title}
          </h1>
          <p className="text-xs text-muted-foreground">
            Created {formatDate(c.createdAt)} ·{' '}
            {c.expiresAt ? `deleted ${formatDate(c.expiresAt)}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="case-status">
            Status
          </label>
          <Select
            id="case-status"
            value={c.status}
            onChange={(e) => update.mutate({ status: e.target.value as Detail['status'] })}
          >
            {Object.entries(STATUS_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
          <label className="sr-only" htmlFor="case-prio">
            Priority
          </label>
          <Select
            id="case-prio"
            value={c.priority}
            onChange={(e) => update.mutate({ priority: e.target.value as Detail['priority'] })}
          >
            {['low', 'medium', 'high', 'urgent'].map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </Select>
          <Button variant="outline" onClick={() => void exportMd()}>
            <Download aria-hidden="true" />
            Export summary
          </Button>
          <Button
            variant="ghost"
            aria-label="Delete case"
            onClick={() => void api.deleteCase(id).then(() => navigate('/cases'))}
          >
            <Trash2 aria-hidden="true" />
          </Button>
        </div>
      </header>

      <Tabs
        label="Case sections"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'evidence', label: `Evidence (${c.evidence.length})` },
          { id: 'entities', label: `Entities (${c.entities.length})` },
          { id: 'assistant', label: 'Assistant' },
          { id: 'timeline', label: 'Timeline & notes' },
          { id: 'complaint', label: 'Report it (1930)' },
        ]}
      />

      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'evidence' && (
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="space-y-3">
              {c.evidence.length === 0 && <p className="text-muted-foreground">No evidence yet.</p>}
              {c.evidence.map((e) => {
                const tone = VERDICT_TONE[e.verdict] ?? VERDICT_TONE.inconclusive!;
                return (
                  <Card key={e.id}>
                    <CardContent className="space-y-2 pt-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge className="font-mono">{e.ref}</Badge>
                        <Badge className={tone.className}>
                          <tone.Icon aria-hidden="true" className="h-3 w-3" />
                          {tone.label}
                          {e.riskScore !== null && ` · ${Math.round(e.riskScore)}/100`}
                        </Badge>
                        <span className="text-sm font-medium">{e.label}</span>
                      </div>
                      <p className="text-sm text-muted-foreground">{e.summary}</p>
                      <p className="text-xs text-muted-foreground">
                        {categoryLabel(e.category)} · added {formatDate(e.addedAt)}
                      </p>
                      <div className="flex gap-2">
                        <Link
                          className="text-sm text-primary hover:underline"
                          to={`/report/${e.reportId}`}
                        >
                          Full report (if not expired)
                        </Link>
                        <button
                          className="text-sm text-muted-foreground hover:text-destructive"
                          onClick={() => remove.mutate(e.id)}
                        >
                          Remove
                        </button>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
            <div className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle>Scan new evidence into this case</CardTitle>
                </CardHeader>
                <CardContent>
                  <Scanner
                    caseId={id}
                    placeholder="Paste another message or link from this incident…"
                  />
                </CardContent>
              </Card>
              {attachable.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle>Attach from your history</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ul className="space-y-2 text-sm">
                      {attachable.slice(0, 10).map((h) => (
                        <li key={h.reportId} className="flex items-center justify-between gap-2">
                          <span className="truncate">
                            {h.label} · {h.verdict}
                          </span>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => attach.mutate(h.reportId)}
                          >
                            Attach
                          </Button>
                        </li>
                      ))}
                    </ul>
                    <ErrorNote error={attach.error} />
                  </CardContent>
                </Card>
              )}
            </div>
          </div>
        )}

        {tab === 'entities' && (
          <div className="overflow-x-auto">
            {c.entities.length === 0 ? (
              <p className="text-muted-foreground">No entities extracted yet.</p>
            ) : (
              <table className="w-full text-left text-sm">
                <thead className="text-xs uppercase text-muted-foreground">
                  <tr>
                    <th scope="col" className="py-2 pr-3">
                      Type
                    </th>
                    <th scope="col" className="py-2 pr-3">
                      Value (personal data masked)
                    </th>
                    <th scope="col" className="py-2">
                      Seen in
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {c.entities.map((e, i) => (
                    <tr key={i}>
                      <td className="py-2 pr-3">{e.type}</td>
                      <td className="py-2 pr-3 font-mono">{e.value}</td>
                      <td className="py-2">
                        {e.evidence.join(', ')}
                        {e.evidence.length > 1 && (
                          <Badge className="ml-2 border-warning/60 text-warning">shared</Badge>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {tab === 'assistant' && (
          <Assistant
            c={c}
            onRun={() => assistant.mutate()}
            running={assistant.isPending}
            error={assistant.error}
          />
        )}

        {tab === 'complaint' && <ComplaintPanel caseId={id} evidenceCount={c.evidence.length} />}

        {tab === 'timeline' && (
          <div className="grid gap-6 lg:grid-cols-2">
            <ol className="space-y-2 border-l pl-4">
              {[...c.timeline].reverse().map((t, i) => (
                <li key={i} className="text-sm">
                  <span className="text-xs text-muted-foreground">
                    {formatDate(t.at)} · {t.type}
                  </span>
                  <p>{t.text}</p>
                </li>
              ))}
            </ol>
            <div className="space-y-3">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (note.trim()) addNote.mutate();
                }}
                className="space-y-2"
              >
                <label htmlFor="note" className="text-sm font-medium">
                  Add a note
                </label>
                <Textarea
                  id="note"
                  rows={3}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={2000}
                />
                <Button type="submit" variant="secondary" disabled={!note.trim()}>
                  Save note
                </Button>
              </form>
              <ul className="space-y-2">
                {c.notes.map((n) => (
                  <li key={n.id} className="rounded-md border p-2 text-sm">
                    <p className="text-xs text-muted-foreground">{formatDate(n.at)}</p>
                    {n.text}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </div>
    </article>
  );
}
