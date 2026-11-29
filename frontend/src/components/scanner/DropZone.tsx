import { motion } from 'framer-motion';
import { FileText, Image, Mail, QrCode, Upload } from 'lucide-react';
import { useDropzone } from 'react-dropzone';
import { cn } from '@/lib/utils';

export const MAX_FILE_MB = 15;
export const MAX_FILES = 10;

const FLOATERS = [
  { Icon: Image, x: -54, r: -14, d: 0 },
  { Icon: QrCode, x: -18, r: -4, d: 0.05 },
  { Icon: FileText, x: 18, r: 6, d: 0.1 },
  { Icon: Mail, x: 54, r: 14, d: 0.15 },
];

/** Accepts anything; the server decides what it is from the bytes (no type picker). */
export function DropZone({
  onFiles,
  disabled,
}: {
  onFiles: (files: File[]) => void;
  disabled?: boolean;
}) {
  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop: (accepted) => onFiles(accepted),
    multiple: true,
    maxFiles: MAX_FILES,
    disabled,
  });
  return (
    <div
      {...getRootProps({
        'aria-label':
          'Add files: screenshots, QR codes, PDFs, Word documents, emails or ZIP archives',
      })}
      className={cn(
        'group relative flex cursor-pointer items-center gap-4 overflow-hidden rounded-2xl p-4 transition-all duration-500 ease-out-expo',
        isDragActive ? 'scale-[1.015] bg-primary/10' : 'bg-background/30 hover:bg-secondary/40',
        disabled && 'cursor-not-allowed opacity-60',
      )}
    >
      <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full">
        <rect
          x="0.75"
          y="0.75"
          style={{ width: 'calc(100% - 1.5px)', height: 'calc(100% - 1.5px)' }}
          rx="15"
          fill="none"
          strokeWidth="1.5"
          strokeDasharray="6 6"
          className={cn(
            'transition-colors duration-300',
            isDragActive
              ? 'animate-dash-flow stroke-primary'
              : 'stroke-border group-hover:animate-dash-flow group-hover:stroke-primary/60',
          )}
        />
      </svg>
      <input {...getInputProps()} data-testid="file-input" />
      <span className="relative grid h-12 w-12 shrink-0 place-items-center">
        {FLOATERS.map(({ Icon, x, r, d }, i) => (
          <motion.span
            key={i}
            aria-hidden="true"
            className="absolute grid h-7 w-7 place-items-center rounded-lg border bg-card text-muted-foreground"
            initial={false}
            animate={
              isDragActive
                ? { x: x * 0.5, y: -10, rotate: r, opacity: 1, scale: 1 }
                : { x: 0, y: 0, rotate: 0, opacity: 0, scale: 0.6 }
            }
            transition={{ type: 'spring', stiffness: 300, damping: 20, delay: d }}
          >
            <Icon className="h-3.5 w-3.5" />
          </motion.span>
        ))}
        <motion.span
          className="relative grid h-12 w-12 place-items-center rounded-xl border bg-card text-primary shadow-card"
          animate={isDragActive ? { y: 6, scale: 0.9 } : { y: 0, scale: 1 }}
          whileHover={{ y: -3 }}
          transition={{ type: 'spring', stiffness: 300, damping: 18 }}
        >
          <Upload
            aria-hidden="true"
            className="h-5 w-5 transition-transform duration-500 group-hover:-translate-y-0.5"
          />
        </motion.span>
      </span>
      <span className="relative min-w-0">
        <span className="block text-sm font-medium">
          {isDragActive ? 'Drop the files here' : 'Drop files here, or click to choose'}
        </span>
        <span className="block text-xs text-muted-foreground">
          Screenshots, QR codes, PDF, DOCX, .eml emails, ZIP · up to {MAX_FILES} files,{' '}
          {MAX_FILE_MB} MB each
        </span>
      </span>
    </div>
  );
}
