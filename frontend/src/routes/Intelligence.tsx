import { motion } from 'framer-motion';
import { PageHeader } from '@/components/layout/PageHeader';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Globe2,
  Search,
  ShieldAlert,
  Tags,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Bar, BarChart, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { FraudGraph } from '@/components/charts/FraudGraph';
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
  Tabs,
  Textarea,
} from '@/components/ui/primitives';
import { api, type Campaign, type DomainLookupResult } from '@/lib/api';
import { csvCell, downloadFile } from '@/lib/download';
import { CATEGORY_LABEL, formatDate } from '@/lib/format';

function Overview() {
  const { data, error } = useQuery({ queryKey: ['intel-overview'], queryFn: api.intelOverview });
  const rows = (data?.trends ?? []).map((t) => ({
    date: t.date.slice(5),
    high: (t.verdicts.high ?? 0) + (t.verdicts.critical ?? 0),
    moderate: t.verdicts.moderate ?? 0,
    other:
      t.total - ((t.verdicts.high ?? 0) + (t.verdicts.critical ?? 0) + (t.verdicts.moderate ?? 0)),
  }));
  const loadedFeeds = data?.feeds?.feeds.filter((f) => f.fetchedAt).length ?? 0;
  const totalFeedEntries =
    data?.feeds?.feeds.reduce((sum, f) => sum + (f.fetchedAt ? f.entries : 0), 0) ?? 0;
  const totalScans = (data?.trends ?? []).reduce((sum, t) => sum + t.total, 0);
  const topTlds = data?.feeds?.topTlds ?? [];

  return (
    <div className="space-y-6">
      <ErrorNote error={error} />
      {data && (
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: 'Active feeds', value: `${loadedFeeds} / ${data.feeds?.feeds.length ?? 0}` },
            { label: 'Local feed URLs', value: totalFeedEntries.toLocaleString() },
            { label: 'Verified DB entries', value: data.scamDatabaseEntries.toLocaleString() },
            { label: 'Scans (30 days)', value: totalScans.toLocaleString() },
          ].map((k) => (
            <div key={k.label} className="surface p-4">
              <dt className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground">
                {k.label}
              </dt>
              <dd className="display mt-2 text-2xl font-extrabold">{k.value}</dd>
            </div>
          ))}
        </dl>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Threat-intelligence feeds</CardTitle>
          <p className="text-xs text-muted-foreground">
            Downloaded and matched locally — submitted URLs are never sent to these feeds.
          </p>
        </CardHeader>
        <CardContent>
          {!data?.feeds ? (
            <p className="text-sm text-muted-foreground">Feed status unavailable.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {data.feeds.feeds.map((f) => (
                <li
                  key={f.name}
                  className="flex flex-wrap justify-between gap-2 rounded border p-2"
                >
                  <span className="font-medium">{f.name}</span>
                  <span className="text-muted-foreground">
                    {f.fetchedAt
                      ? `${f.entries.toLocaleString()} entries · updated ${formatDate(f.fetchedAt)}`
                      : `not loaded${f.error ? ` (${f.error})` : ''}`}
                  </span>
                  <span className="w-full text-xs text-muted-foreground">{f.licence}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Scans on this instance (last 30 days)</CardTitle>
          <p className="text-xs text-muted-foreground">{data?.note}</p>
        </CardHeader>
        <CardContent>
          {rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No scans recorded yet.</p>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={rows}>
                  <XAxis
                    dataKey="date"
                    tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 11 }}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 11 }}
                  />
                  <Tooltip
                    contentStyle={{
                      background: 'hsl(var(--card))',
                      border: '1px solid hsl(var(--border))',
                    }}
                  />
                  <Legend />
                  <Bar
                    dataKey="high"
                    name="High / critical"
                    stackId="a"
                    fill="hsl(var(--destructive))"
                  />
                  <Bar dataKey="moderate" name="Moderate" stackId="a" fill="hsl(var(--warning))" />
                  <Bar
                    dataKey="other"
                    name="Low / limited / inconclusive"
                    stackId="a"
                    fill="hsl(var(--primary))"
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>
      {topTlds.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Most common TLDs in phishing feeds</CardTitle>
            <p className="text-xs text-muted-foreground">
              Computed locally from the downloaded feed entries.
            </p>
          </CardHeader>
          <CardContent>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topTlds.slice(0, 10)}>
                  <XAxis
                    dataKey="tld"
                    tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 11 }}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 11 }}
                  />
                  <Tooltip
                    contentStyle={{
                      background: 'hsl(var(--card))',
                      border: '1px solid hsl(var(--border))',
                    }}
                  />
                  <Bar
                    dataKey="count"
                    name="Feed entries"
                    fill="hsl(var(--primary))"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function DomainDossier({ data }: { data: DomainLookupResult }) {
  const [showRaw, setShowRaw] = useState(false);
  const blacklistHits = data.detectoBlacklist ?? [];
  const hasThreat = Boolean(
    data.lookalike?.brand || data.threatIntel.length > 0 || blacklistHits.length > 0,
  );

  return (
    <div className="space-y-4 rounded-lg border bg-background p-4 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-mono text-base font-semibold">{data.domain}</p>
          <p className="text-xs text-muted-foreground">
            Registered domain: <span className="font-mono">{data.registeredDomain}</span>
          </p>
        </div>
        <Badge
          className={
            hasThreat ? 'border-destructive/60 text-destructive' : 'border-primary/50 text-primary'
          }
        >
          {hasThreat ? (
            <ShieldAlert aria-hidden="true" className="h-3 w-3" />
          ) : (
            <CheckCircle2 aria-hidden="true" className="h-3 w-3" />
          )}
          {hasThreat ? 'Indicators found' : 'No local hits'}
        </Badge>
      </div>

      {data.lookalike?.brand && (
        <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs">
          <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
          <div>
            <p className="font-semibold text-destructive">
              Possible lookalike of {data.lookalike.brand}
            </p>
            {data.lookalike.reason && (
              <p className="text-muted-foreground">{data.lookalike.reason}</p>
            )}
          </div>
        </div>
      )}

      {blacklistHits.length > 0 && (
        <div className="space-y-1.5">
          <p className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-destructive">
            Detecto blacklist ({blacklistHits.length})
          </p>
          <ul className="space-y-1 text-xs">
            {blacklistHits.map((b, i) => (
              <li key={i} className="rounded border border-destructive/40 bg-destructive/5 p-2">
                {b.reason}
                {b.reviewedAt && (
                  <span className="ml-2 text-muted-foreground">
                    (reviewed {formatDate(b.reviewedAt)})
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="space-y-1.5">
        <p className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-muted-foreground">
          Threat-intelligence feeds ({data.threatIntel.length})
        </p>
        {data.threatIntel.length > 0 ? (
          <ul className="space-y-1 font-mono text-xs">
            {data.threatIntel.map((h, i) => (
              <li key={i} className="break-all rounded border border-destructive/30 p-2">
                {h.matched} <span className="text-muted-foreground">({h.source})</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground">
            {data.feedsAvailable
              ? 'Not listed in downloaded feeds. Absence from a feed does not prove a domain is safe.'
              : 'Local threat feeds are not currently loaded on this instance.'}
          </p>
        )}
      </div>

      {data.intel && Object.keys(data.intel).length > 0 && (
        <div className="space-y-1.5">
          <p className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-muted-foreground">
            DNS / RDAP / TLS context
          </p>
          <dl className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {Object.entries(data.intel).map(([k, v]) => (
              <div key={k} className="rounded border p-2 text-xs">
                <dt className="font-mono text-[10px] uppercase text-muted-foreground">{k}</dt>
                <dd className="mt-0.5 break-all font-mono">
                  {v === null || v === undefined
                    ? '—'
                    : typeof v === 'object'
                      ? JSON.stringify(v)
                      : String(v)}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      {data.externalTransmissions.length > 0 && (
        <p className="text-[11px] text-muted-foreground">
          External lookups performed:{' '}
          {data.externalTransmissions.map((t) => `${t.service} (${t.what})`).join('; ')}.
        </p>
      )}

      <div className="flex items-center justify-between border-t pt-3">
        <p className="text-[11px] text-muted-foreground">{data.note}</p>
        <button
          type="button"
          onClick={() => setShowRaw((s) => !s)}
          className="font-mono text-[11px] text-primary hover:underline"
        >
          {showRaw ? 'Hide JSON' : 'Raw JSON'}
        </button>
      </div>
      {showRaw && (
        <pre className="max-h-72 overflow-auto rounded-md border bg-card p-3 font-mono text-xs">
          {JSON.stringify(data, null, 2)}
        </pre>
      )}
    </div>
  );
}

function Explorer({ initialQuery = '' }: { initialQuery?: string }) {
  const [q, setQ] = useState(initialQuery);
  const [domainInput, setDomainInput] = useState(
    initialQuery && !initialQuery.includes(' ') && initialQuery.includes('.') ? initialQuery : '',
  );
  const [entityText, setEntityText] = useState('');
  const m = useMutation({ mutationFn: (term: string) => api.intelSearch(term) });
  const dom = useMutation({ mutationFn: (d: string) => api.domain(d) });
  const ent = useMutation({ mutationFn: (t: string) => api.extractEntities(t) });

  useEffect(() => {
    if (initialQuery.trim().length >= 3) {
      setQ(initialQuery);
      m.mutate(initialQuery.trim());
    }
    // Only auto-run when the URL query changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery]);

  const exportCsv = () => {
    if (!m.data?.results.length) return;
    const header = ['url', 'source', 'fetchedAt'].map(csvCell).join(',');
    const lines = m.data.results.map((r) => [r.url, r.source, r.fetchedAt].map(csvCell).join(','));
    downloadFile([header, ...lines].join('\n'), 'detecto-feed-matches.csv', 'text/csv');
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Threat explorer</CardTitle>
          <p className="text-xs text-muted-foreground">
            Search the locally cached phishing / malware URL feeds.
          </p>
        </CardHeader>
        <CardContent className="space-y-3">
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (q.trim().length >= 3) m.mutate(q.trim());
            }}
          >
            <label htmlFor="intel-q" className="sr-only">
              Search term
            </label>
            <Input
              id="intel-q"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Domain or keyword, e.g. 'kyc' or 'login'"
              className="min-w-[220px] flex-1"
            />
            <Button type="submit" disabled={q.trim().length < 3 || m.isPending}>
              <Search aria-hidden="true" />
              Search
            </Button>
            {m.data && m.data.results.length > 0 && (
              <>
                <Button type="button" variant="outline" onClick={exportCsv}>
                  <Download aria-hidden="true" />
                  CSV
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    downloadFile(
                      JSON.stringify(m.data.results, null, 2),
                      'detecto-feed-matches.json',
                      'application/json',
                    )
                  }
                >
                  <Download aria-hidden="true" />
                  JSON
                </Button>
              </>
            )}
          </form>
          <ErrorNote error={m.error} />
          {m.data &&
            (m.data.results.length ? (
              <div className="space-y-2">
                <p className="text-xs text-muted-foreground">
                  {m.data.results.length} matching URL{m.data.results.length === 1 ? '' : 's'}
                </p>
                <ul className="max-h-80 space-y-1 overflow-auto font-mono text-xs">
                  {m.data.results.map((r, i) => (
                    <li key={i} className="break-all rounded border p-2">
                      {r.url} <span className="text-muted-foreground">({r.source})</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                No matches in the loaded feeds. Absence from a feed does not mean a site is safe.
              </p>
            ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Globe2 aria-hidden="true" className="h-4 w-4 text-primary" />
            Domain intelligence lookup
          </CardTitle>
          <p className="text-xs text-muted-foreground">
            Run a live lookup for domain registration, DNS, TLS, and local feed status.
          </p>
        </CardHeader>
        <CardContent className="space-y-3">
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const clean =
                domainInput
                  .trim()
                  .replace(/^https?:\/\//i, '')
                  .split('/')[0] ?? '';
              if (clean.includes('.')) dom.mutate(clean);
            }}
          >
            <label htmlFor="intel-domain" className="sr-only">
              Domain name
            </label>
            <Input
              id="intel-domain"
              value={domainInput}
              onChange={(e) => setDomainInput(e.target.value)}
              placeholder="e.g. example.com"
              className="min-w-[220px] flex-1 font-mono"
            />
            <Button type="submit" disabled={!domainInput.includes('.') || dom.isPending}>
              {dom.isPending ? 'Looking up…' : 'Inspect domain'}
            </Button>
          </form>
          <ErrorNote error={dom.error} />
          {dom.data && <DomainDossier data={dom.data} />}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Tags aria-hidden="true" className="h-4 w-4 text-primary" />
            Server entity extractor
          </CardTitle>
          <p className="text-xs text-muted-foreground">
            Run Detecto’s AI-service extractor to pull and redact URLs, domains, phones, UPI IDs,
            emails, and wallets. Nothing is fetched externally.
          </p>
        </CardHeader>
        <CardContent className="space-y-3">
          <label htmlFor="intel-entities" className="sr-only">
            Text for entity extraction
          </label>
          <Textarea
            id="intel-entities"
            rows={3}
            value={entityText}
            onChange={(e) => setEntityText(e.target.value)}
            placeholder="Paste a suspicious message to extract masked entities via the server…"
          />
          <Button
            type="button"
            onClick={() => ent.mutate(entityText)}
            disabled={!entityText.trim() || ent.isPending}
          >
            {ent.isPending ? 'Extracting…' : 'Extract entities'}
          </Button>
          <ErrorNote error={ent.error} />
          {ent.data &&
            (ent.data.entities.length > 0 ? (
              <ul className="flex flex-wrap gap-2">
                {ent.data.entities.map((e, i) => {
                  const pivotDomain =
                    (e.type === 'domain' || e.type === 'url') && !e.value.includes('•');
                  return (
                    <li key={i} className="flex items-center gap-1">
                      <Badge className="py-1 font-mono">
                        <span className="text-muted-foreground">{e.type}</span> {e.value}
                      </Badge>
                      {pivotDomain && (
                        <button
                          type="button"
                          onClick={() => {
                            const host = e.value.replace(/^https?:\/\//i, '').split('/')[0] ?? '';
                            if (host.includes('.')) {
                              setDomainInput(host);
                              dom.mutate(host);
                            }
                          }}
                          className="rounded border border-border px-1.5 py-0.5 font-mono text-[10px] text-primary hover:border-primary/50"
                        >
                          Inspect
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No entities detected in that text.</p>
            ))}
        </CardContent>
      </Card>
    </div>
  );
}

function Similarity() {
  const [text, setText] = useState('');
  const m = useMutation({ mutationFn: () => api.similar(text) });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Scam similarity search</CardTitle>
        <p className="text-xs text-muted-foreground">
          Find known scam/spam messages with similar wording.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        <label htmlFor="sim-text" className="sr-only">
          Message
        </label>
        <Textarea
          id="sim-text"
          rows={3}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Paste a message…"
        />
        <Button onClick={() => m.mutate()} disabled={text.trim().length < 10 || m.isPending}>
          Find similar
        </Button>
        <ErrorNote error={m.error} />
        {m.data && (
          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">
              Method: {m.data.backend} · searched {m.data.corpusSize.toLocaleString()} reference
              messages. {m.data.note}
            </p>
            <ul className="space-y-2 text-sm">
              {m.data.matches.map((x) => (
                <li key={x.id} className="rounded border p-2">
                  <p>{x.text}</p>
                  <p className="text-xs text-muted-foreground">
                    similarity {x.similarity.toFixed(2)} · {x.source}
                  </p>
                </li>
              ))}
              {m.data.matches.length === 0 && (
                <li className="text-muted-foreground">No similar messages found.</li>
              )}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function CampaignCard({ c }: { c: Campaign }) {
  const peak = Math.max(1, ...c.lastEightWeeks);
  return (
    <li className="space-y-2 rounded border p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{c.size} reports</span>
        {c.activeThisWeek && (
          <span className="rounded bg-red-100 px-1.5 py-0.5 text-xs text-red-800">
            active this week
          </span>
        )}
        {Object.entries(c.categories).map(([k, n]) => (
          <span key={k} className="rounded bg-muted px-1.5 py-0.5 text-xs">
            {CATEGORY_LABEL[k] ?? k} × {n}
          </span>
        ))}
      </div>
      <p className="text-muted-foreground">“{c.example}”</p>
      {c.topTerms.length > 0 && <p className="text-xs">Key words: {c.topTerms.join(', ')}</p>}
      {c.sharedEntities.length > 0 && (
        <p className="break-all text-xs">Shared evidence: {c.sharedEntities.join(', ')}</p>
      )}
      <p className="text-xs text-muted-foreground">
        Linked by similar wording {c.linkedBy.wording}× and shared evidence{' '}
        {c.linkedBy.sharedEntity}×{c.firstSeen && ` · first seen ${formatDate(c.firstSeen)}`}
        {c.lastSeen && ` · last seen ${formatDate(c.lastSeen)}`}
      </p>
      <div
        className="flex h-8 items-end gap-1"
        aria-label="Reports in each of the last eight weeks"
      >
        {c.lastEightWeeks.map((n, i) => (
          <div
            key={i}
            title={`${n} report(s), ${7 - i} week(s) ago`}
            className="w-3 rounded-sm bg-primary/70"
            style={{ height: `${Math.max(6, (n / peak) * 100)}%`, opacity: n ? 1 : 0.25 }}
          />
        ))}
      </div>
    </li>
  );
}

function Campaigns() {
  const { data, error } = useQuery({ queryKey: ['campaigns'], queryFn: api.campaigns });
  const [text, setText] = useState('');
  const m = useMutation({ mutationFn: () => api.matchCampaign(text) });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Scam campaigns</CardTitle>
        <p className="text-xs text-muted-foreground">
          {data?.method ??
            'Human-reviewed scam reports grouped by similar wording or shared evidence.'}
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <ErrorNote error={error} />
        <div className="space-y-2">
          <label htmlFor="camp-text" className="text-sm font-medium">
            Is this message part of a known campaign?
          </label>
          <Textarea
            id="camp-text"
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Paste a message…"
          />
          <Button onClick={() => m.mutate()} disabled={text.trim().length < 10 || m.isPending}>
            Check campaigns
          </Button>
          <ErrorNote error={m.error} />
          {m.data &&
            (m.data.match ? (
              <div role="status" className="space-y-1">
                <p className="text-sm font-medium">
                  Matches a campaign of {m.data.match.size} reviewed reports (by{' '}
                  {m.data.match.matchedBy}).
                </p>
                <ul>
                  <CampaignCard c={m.data.match} />
                </ul>
              </div>
            ) : (
              <p role="status" className="text-sm text-muted-foreground">
                Not part of any known campaign. This is not proof that it is safe.
              </p>
            ))}
        </div>
        {data && data.stats.entries === 0 && (
          <p className="text-sm text-muted-foreground">
            The scam database is empty. Campaigns appear after community reports are verified by a
            reviewer.
          </p>
        )}
        {data && data.stats.entries > 0 && (
          <p className="text-sm">
            {data.stats.campaigns} campaigns · {data.stats.inCampaigns} of {data.stats.entries}{' '}
            reviewed reports belong to one
          </p>
        )}
        <ul className="space-y-3">
          {data?.campaigns.map((c) => (
            <CampaignCard key={c.id} c={c} />
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function Graph() {
  const { data, error } = useQuery({ queryKey: ['graph'], queryFn: api.graph });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Fraud graph</CardTitle>
        <p className="text-xs text-muted-foreground">
          Built only from human-reviewed scam database entries. Two reports are linked only when
          they share an extracted entity (domain, UPI ID, phone, email, wallet).
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        <ErrorNote error={error} />
        {data && data.stats.entries === 0 && (
          <p className="text-sm text-muted-foreground">
            The scam database is empty. Entries appear after community reports are verified by a
            reviewer.
          </p>
        )}
        {data && data.elements.length > 0 && <FraudGraph graph={data} />}
        {data && data.clusters.length > 0 && (
          <ul className="space-y-1 text-sm">
            {data.clusters.map((c, i) => (
              <li key={i}>
                Cluster {i + 1}: {c.entries.length} reports sharing {c.sharedEntities.join(', ')}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function Report() {
  const [text, setText] = useState('');
  const [url, setUrl] = useState('');
  const [category, setCategory] = useState('communication.phishing');
  const m = useMutation({
    mutationFn: () => api.communityReport(text, category, url || undefined),
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Report a scam</CardTitle>
        <p className="text-xs text-muted-foreground">
          Reports are checked by a human reviewer before entering the scam database. They are never
          used for training automatically.
        </p>
      </CardHeader>
      <CardContent>
        {m.isSuccess ? (
          <p role="status" className="text-sm text-primary">
            {m.data.message}
          </p>
        ) : (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              m.mutate();
            }}
          >
            <label htmlFor="cr-text" className="text-sm font-medium">
              Scam message (remove your own personal details)
            </label>
            <Textarea
              id="cr-text"
              rows={4}
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={5000}
            />
            <label htmlFor="cr-url" className="text-sm font-medium">
              Link (optional)
            </label>
            <Input
              id="cr-url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://…"
            />
            <label htmlFor="cr-cat" className="text-sm font-medium">
              Category
            </label>
            <Select
              id="cr-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full"
            >
              {Object.entries(CATEGORY_LABEL)
                .filter(([k]) => k !== 'unknown')
                .map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
            </Select>
            <ErrorNote error={m.error} />
            <Button type="submit" disabled={text.trim().length < 10 || m.isPending}>
              Submit for review
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

const VALID_TABS = new Set(['overview', 'explorer', 'similar', 'campaigns', 'graph', 'report']);

export function Intelligence() {
  const [params, setParams] = useSearchParams();
  const rawTab = params.get('tab') ?? 'overview';
  const tab = VALID_TABS.has(rawTab) ? rawTab : 'overview';
  const initialQuery = params.get('q') ?? '';
  const setTab = (next: string) => {
    const copy = new URLSearchParams(params);
    copy.set('tab', next);
    if (next !== 'explorer') copy.delete('q');
    setParams(copy, { replace: true });
  };
  return (
    <section aria-labelledby="intel-title" className="space-y-6">
      <PageHeader
        id="intel-title"
        eyebrow="Threat research"
        title={
          <>
            Detecto <span className="accent-word">Intelligence</span>
          </>
        }
        description="Threat research built only on evidence."
      />
      <Tabs
        label="Intelligence sections"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'overview', label: 'Overview & trends' },
          { id: 'explorer', label: 'Threat explorer' },
          { id: 'similar', label: 'Similarity search' },
          { id: 'campaigns', label: 'Scam campaigns' },
          { id: 'graph', label: 'Fraud graph' },
          { id: 'report', label: 'Report a scam' },
        ]}
      />
      <motion.div
        key={tab}
        initial={{ opacity: 0, y: 12, filter: 'blur(4px)' }}
        animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
        role="tabpanel"
        id={`panel-${tab}`}
        aria-labelledby={`tab-${tab}`}
      >
        {tab === 'overview' && <Overview />}
        {tab === 'explorer' && <Explorer initialQuery={initialQuery} />}
        {tab === 'similar' && <Similarity />}
        {tab === 'campaigns' && <Campaigns />}
        {tab === 'graph' && <Graph />}
        {tab === 'report' && <Report />}
      </motion.div>
    </section>
  );
}
