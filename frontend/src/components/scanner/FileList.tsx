import { FileText, Image, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatBytes } from '@/lib/format';
import { MAX_FILE_MB } from './DropZone';

export function FileList({
  files,
  onRemove,
}: {
  files: File[];
  onRemove: (index: number) => void;
}) {
  if (!files.length) return null;
  return (
    <ul aria-label="Evidence to analyse" className="divide-y rounded-lg border">
      {files.map((f, i) => {
        const tooBig = f.size > MAX_FILE_MB * 1024 * 1024;
        const Icon = f.type.startsWith('image/') ? Image : FileText;
        return (
          <li key={`${f.name}-${i}`} className="flex items-center gap-3 px-3 py-2 text-sm">
            <Icon aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate">{f.name}</span>
            <span className={tooBig ? 'text-destructive' : 'text-muted-foreground'}>
              {formatBytes(f.size)}
              {tooBig && ' · too large'}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Remove ${f.name}`}
              onClick={() => onRemove(i)}
            >
              <X aria-hidden="true" />
            </Button>
          </li>
        );
      })}
    </ul>
  );
}
