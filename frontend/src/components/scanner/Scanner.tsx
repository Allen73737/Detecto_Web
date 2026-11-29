import { useMutation } from '@tanstack/react-query';
import { Loader2, ScanSearch } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { ErrorNote, Textarea } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { DropZone, MAX_FILE_MB, MAX_FILES } from './DropZone';
import { FileList } from './FileList';

export const MAX_TEXT = 10_000;

/** The universal scanner: paste anything and/or drop files. No type selection. */
export function Scanner({
  placeholder = 'Paste a suspicious message, email text, or link…',
  caseId,
}: {
  placeholder?: string;
  caseId?: string;
}) {
  const [text, setText] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const navigate = useNavigate();
  const tooLong = text.length > MAX_TEXT;
  const tooBig = files.some((f) => f.size > MAX_FILE_MB * 1024 * 1024);
  const empty = !text.trim() && files.length === 0;

  const mutation = useMutation({
    mutationFn: () => api.analyze(text, files),
    onSuccess: ({ scanId }) => navigate(`/scan/${scanId}${caseId ? `?case=${caseId}` : ''}`),
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!empty && !tooLong && !tooBig) mutation.mutate();
      }}
      className="space-y-4"
    >
      <div>
        <label htmlFor="scan-text" className="sr-only">
          Text or link to check
        </label>
        <Textarea
          id="scan-text"
          rows={6}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={placeholder}
          aria-describedby="scan-text-count"
          className="resize-y text-base"
        />
        <p
          id="scan-text-count"
          className={`mt-1 text-right text-xs ${tooLong ? 'text-destructive' : 'text-muted-foreground'}`}
        >
          {text.length.toLocaleString()} / {MAX_TEXT.toLocaleString()} characters
          {tooLong && ' — too long'}
        </p>
      </div>
      <DropZone
        disabled={mutation.isPending}
        onFiles={(added) => setFiles((prev) => [...prev, ...added].slice(0, MAX_FILES))}
      />
      <FileList
        files={files}
        onRemove={(i) => setFiles((prev) => prev.filter((_, j) => j !== i))}
      />
      <ErrorNote error={mutation.error} />
      <Button
        type="submit"
        size="lg"
        className="w-full sm:w-auto"
        disabled={empty || tooLong || tooBig || mutation.isPending}
      >
        {mutation.isPending ? (
          <Loader2 aria-hidden="true" className="animate-spin" />
        ) : (
          <ScanSearch aria-hidden="true" />
        )}
        {mutation.isPending ? 'Uploading…' : 'Analyze Now'}
      </Button>
    </form>
  );
}
