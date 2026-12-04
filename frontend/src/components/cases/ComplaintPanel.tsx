import { useQuery } from '@tanstack/react-query';
import { Check, Copy, Download, ExternalLink, PhoneCall } from 'lucide-react';
import { useState } from 'react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Badge, ErrorNote } from '@/components/ui/primitives';
import { api, type ComplaintPack } from '@/lib/api';
import { cn } from '@/lib/utils';

function CopyButton({ value, label }: { value: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      size="sm"
      variant="ghost"
      aria-label={`Copy ${label}`}
      onClick={() =>
        void navigator.clipboard.writeText(value).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        })
      }
    >
      {done ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
      {done ? 'Copied' : 'Copy'}
    </Button>
  );
}

/** Ready-to-file draft for cybercrime.gov.in: copy each field into the portal's form. */
export function ComplaintPanel({
  caseId,
  evidenceCount,
}: {
  caseId: string;
  evidenceCount: number;
}) {
  const { data, error, isPending } = useQuery<ComplaintPack>({
    queryKey: ['complaint', caseId, evidenceCount],
    queryFn: () => api.complaint(caseId),
    enabled: evidenceCount > 0,
  });

  if (evidenceCount === 0)
    return <p className="text-muted-foreground">Add evidence first, then prepare a complaint.</p>;
  if (error) return <ErrorNote error={error} />;
  if (isPending || !data) return <p className="text-muted-foreground">Preparing complaint…</p>;

  const download = async () => {
    const url = URL.createObjectURL(new Blob([data.text], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `cybercrime-complaint-${caseId.slice(0, 8)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
      <div className="space-y-4">
        <div className="surface flex flex-wrap items-center gap-3 border-l-4 border-l-destructive p-4">
          <PhoneCall aria-hidden="true" className="h-5 w-5 text-destructive" />
          <p className="flex-1 text-sm">
            <strong>Lost money?</strong> Call <strong>{data.helpline}</strong> first — the earlier
            it is reported, the better the chance of freezing it.
          </p>
          <a
            href={`tel:${data.helpline}`}
            className={buttonVariants({ variant: 'outline', size: 'sm' })}
          >
            Call {data.helpline}
          </a>
        </div>
        <ol className="space-y-3">
          {data.fields.map((f) => (
            <li key={f.label} className="surface p-4">
              <div className="flex flex-wrap items-center gap-2">
                <p className="flex-1 text-[13px] font-semibold">{f.label}</p>
                {f.needsInput && (
                  <Badge className="border-warning text-warning">You fill this in</Badge>
                )}
                <CopyButton value={f.value} label={f.label} />
              </div>
              <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">{f.value}</p>
            </li>
          ))}
        </ol>
      </div>
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <a
            href={data.portal}
            target="_blank"
            rel="noreferrer noopener"
            className={cn(buttonVariants(), 'group')}
          >
            Open cybercrime.gov.in
            <ExternalLink aria-hidden="true" />
          </a>
          <Button variant="outline" onClick={() => void download()}>
            <Download aria-hidden="true" />
            Download draft
          </Button>
          <CopyButton value={data.text} label="whole draft" />
        </div>
        <section className="surface p-4" aria-labelledby="suspects-h">
          <h3 id="suspects-h" className="eyebrow mb-3">
            Suspect details
          </h3>
          {data.suspects.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              None extracted. Add any numbers, UPI IDs or links you have.
            </p>
          ) : (
            <ul className="space-y-2 text-sm">
              {data.suspects.map((s) => (
                <li key={`${s.type}:${s.value}`} className="flex flex-wrap items-center gap-2">
                  <span className="text-muted-foreground">{s.label}</span>
                  <code className="break-all font-mono">{s.value}</code>
                  {s.masked && <Badge>partly masked</Badge>}
                  <span className="text-xs text-muted-foreground">{s.evidence.join(', ')}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="surface p-4" aria-labelledby="checklist-h">
          <h3 id="checklist-h" className="eyebrow mb-3">
            Keep ready
          </h3>
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
            {data.checklist.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </section>
        <ul className="space-y-1 text-xs text-muted-foreground">
          {data.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
