import { PageHeader } from '@/components/layout/PageHeader';
import { Stagger, StaggerItem } from '@/components/motion';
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
    <section aria-labelledby="cases-title" className="space-y-6">
      <PageHeader
        id="cases-title"
        eyebrow="Case files"
        title="Investigations"
        description="Group evidence about one incident, see shared entities, and run the investigation assistant. Cases belong to this browser session and are deleted after 30 days."
      />
      {attach && (
        <p role="status" className="rounded-lg border border-primary/50 bg-accent p-4 text-sm">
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
      {data && data.items.length === 0 && (
        <p className="rounded-lg border border-dashed p-10 text-muted-foreground">No cases yet.</p>
      )}
      <Stagger as="ul" className="grid gap-3 lg:grid-cols-2">
        {data?.items.map((c) => (
          <StaggerItem
            as="li"
            key={c.id}
            className="spotlight surface surface-hover group flex flex-wrap items-center gap-3 p-4 hover:-translate-y-1"
          >
            <span className="grid h-10 w-10 place-items-center rounded-lg border bg-background text-primary transition-transform duration-500 ease-spring group-hover:-rotate-6">
              <FolderOpen aria-hidden="true" className="h-5 w-5" />
            </span>
            <Link
              to={`/cases/${c.id}`}
              className="link-underline min-w-[55%] flex-1 truncate font-medium sm:min-w-0"
            >
              {c.title}
            </Link>
            <Badge>{STATUS_LABEL[c.status]}</Badge>
            <Badge>priority: {c.priority}</Badge>
            {c.shared && <Badge className="border-primary text-primary">Team</Badge>}
            <span className="text-xs text-muted-foreground">
              {c.evidenceCount} evidence · updated {formatDate(c.updatedAt)}
            </span>
            {attach && (
              <Button size="sm" variant="secondary" onClick={() => attachTo.mutate(c.id)}>
                Attach here
              </Button>
            )}
          </StaggerItem>
        ))}
      </Stagger>
    </section>
  );
}
