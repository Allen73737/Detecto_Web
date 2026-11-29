import { AnimatePresence, motion } from 'framer-motion';
import { FileArchive, FileText, Image, Mail, X } from 'lucide-react';
import { formatBytes } from '@/lib/format';
import { cn } from '@/lib/utils';
import { MAX_FILE_MB } from './DropZone';

function iconFor(f: File) {
  if (f.type.startsWith('image/')) return Image;
  if (/\.eml$/i.test(f.name)) return Mail;
  if (/\.zip$/i.test(f.name)) return FileArchive;
  return FileText;
}

export function FileList({
  files,
  onRemove,
}: {
  files: File[];
  onRemove: (index: number) => void;
}) {
  if (!files.length) return null;
  return (
    <ul aria-label="Evidence to analyse" className="space-y-2">
      <AnimatePresence initial={false}>
        {files.map((f, i) => {
          const tooBig = f.size > MAX_FILE_MB * 1024 * 1024;
          const Icon = iconFor(f);
          return (
            <motion.li
              key={`${f.name}-${f.size}-${i}`}
              layout
              initial={{ opacity: 0, y: 10, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 24, scale: 0.96, transition: { duration: 0.2 } }}
              transition={{ type: 'spring', stiffness: 380, damping: 30 }}
              className={cn(
                'group flex items-center gap-3 rounded-xl border bg-background/50 px-3 py-2 text-sm',
                tooBig && 'border-destructive/50',
              )}
            >
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-secondary text-primary">
                <Icon aria-hidden="true" className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1 truncate font-medium">{f.name}</span>
              <span
                className={cn(
                  'font-mono text-xs',
                  tooBig ? 'text-destructive' : 'text-muted-foreground',
                )}
              >
                {formatBytes(f.size)}
                {tooBig && ' · too large'}
              </span>
              <button
                type="button"
                aria-label={`Remove ${f.name}`}
                onClick={() => onRemove(i)}
                className="grid h-7 w-7 place-items-center rounded-full text-muted-foreground transition-all duration-300 hover:rotate-90 hover:bg-destructive/15 hover:text-destructive"
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </motion.li>
          );
        })}
      </AnimatePresence>
    </ul>
  );
}
