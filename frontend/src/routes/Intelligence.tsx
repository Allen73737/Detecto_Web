import { motion } from 'framer-motion';
import { PageHeader } from '@/components/layout/PageHeader';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { useState } from 'react';
import { Bar, BarChart, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { FraudGraph } from '@/components/charts/FraudGraph';
import { Button } from '@/components/ui/button';
import {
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
import { api, type Campaign } from '@/lib/api';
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
  return (
    <div className="space-y-6">
      <ErrorNote error={error} />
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
    </div>
  );
}

function Explorer() {
  const [q, setQ] = useState('');
  const m = useMutation({ mutationFn: () => api.intelSearch(q) });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Threat explorer</CardTitle>
        <p className="text-xs text-muted-foreground">
          Search the locally cached phishing / malware URL feeds.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (q.trim().length >= 3) m.mutate();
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
          />
          <Button type="submit" disabled={q.trim().length < 3}>
            <Search aria-hidden="true" />
            Search
          </Button>
        </form>
        <ErrorNote error={m.error} />
        {m.data &&
          (m.data.results.length ? (
            <ul className="max-h-80 space-y-1 overflow-auto font-mono text-xs">
              {m.data.results.map((r, i) => (
                <li key={i} className="break-all rounded border p-1">
                  {r.url} <span className="text-muted-foreground">({r.source})</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              No matches in the loaded feeds. Absence from a feed does not mean a site is safe.
            </p>
          ))}
      </CardContent>
    </Card>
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

export function Intelligence() {
  const [tab, setTab] = useState('overview');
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
        {tab === 'explorer' && <Explorer />}
        {tab === 'similar' && <Similarity />}
        {tab === 'campaigns' && <Campaigns />}
        {tab === 'graph' && <Graph />}
        {tab === 'report' && <Report />}
      </motion.div>
    </section>
  );
}
