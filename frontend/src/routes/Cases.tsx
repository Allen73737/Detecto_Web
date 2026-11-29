import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FolderOpen, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Badge, Card, CardContent, ErrorNote, Input, Select } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/format';

export const STATUS_LABEL: Record<string, string> = {
  new: 'New',
  in_progress: 'In progress',
  needs_review: 'Needs review',
  resolved: 'Resolved',
  archived: 'Archived',
};

export function Cases() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const attach = params.get('attach');
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState('medium');
  const { data, error } = useQuery({ queryKey: ['cases'], queryFn: api.cases });

  const create = useMutation({
    mutationFn: async () => {
      const c = await api.createCase(title, priority);
      if (attach) await api.attachEvidence(c.id, attach);
      return c;
    },
    onSuccess: (c) => {
      void qc.invalidateQueries({ queryKey: ['cases'] });
      navigate(`/cases/${c.id}`);
    },
  });
  const attachTo = useMutation({
    mutationFn: (caseId: string) => api.attachEvidence(caseId, attach!),
    onSuccess: (c) => navigate(`/cases/${c.id}`),
  });

  return (
    <section aria-labelledby="cases-title" className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 id="cases-title" className="text-2xl font-semibold">
          Investigations
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Group evidence about one incident, see shared entities, and run the investigation
          assistant. Cases belong to this browser session and are deleted after 30 days.
        </p>
      </div>
      {attach && (
        <p role="status" className="rounded-md border border-primary/50 p-3 text-sm">
          Choose a case below, or create a new one, to attach the report.
        </p>
      )}
      <Card>
        <CardContent className="pt-5">
          <form
            className="flex flex-col gap-3 sm:flex-row"
            onSubmit={(e) => {
              e.preventDefault();
              if (title.trim()) create.mutate();
            }}
          >
            <label htmlFor="case-title" className="sr-only">
              Case title
            </label>
            <Input
              id="case-title"
              placeholder="e.g. 'Work-from-home job offer on WhatsApp'"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={140}
            />
            <label htmlFor="case-priority" className="sr-only">
              Priority
            </label>
            <Select
              id="case-priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </Select>
            <Button type="submit" disabled={!title.trim() || create.isPending}>
              <Plus aria-hidden="true" />
              New case
            </Button>
          </form>
          <ErrorNote error={create.error ?? attachTo.error} />
        </CardContent>
      </Card>
      <ErrorNote error={error} />
      {data && data.items.length === 0 && <p className="text-muted-foreground">No cases yet.</p>}
      <ul className="space-y-2">
        {data?.items.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
            <FolderOpen aria-hidden="true" className="h-5 w-5 text-primary" />
            <Link
              to={`/cases/${c.id}`}
              className="min-w-0 flex-1 truncate font-medium hover:underline"
            >
              {c.title}
            </Link>
            <Badge>{STATUS_LABEL[c.status]}</Badge>
            <Badge>priority: {c.priority}</Badge>
            <span className="text-xs text-muted-foreground">
              {c.evidenceCount} evidence · updated {formatDate(c.updatedAt)}
            </span>
            {attach && (
              <Button size="sm" variant="secondary" onClick={() => attachTo.mutate(c.id)}>
                Attach here
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
