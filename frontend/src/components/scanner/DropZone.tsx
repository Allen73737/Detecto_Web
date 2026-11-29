import { FileUp } from 'lucide-react';
import { useDropzone } from 'react-dropzone';
import { cn } from '@/lib/utils';

export const MAX_FILE_MB = 15;
export const MAX_FILES = 10;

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
        'flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-6 text-center transition-colors',
        isDragActive ? 'border-primary bg-accent' : 'hover:border-primary/60',
        disabled && 'cursor-not-allowed opacity-60',
      )}
    >
      <input {...getInputProps()} data-testid="file-input" />
      <FileUp aria-hidden="true" className="h-6 w-6 text-primary" />
      <p className="text-sm font-medium">
        {isDragActive ? 'Drop the files here' : 'Drop files here, or click to choose'}
      </p>
      <p className="text-xs text-muted-foreground">
        Screenshots, QR codes, PDF, DOCX, .eml emails, ZIP · up to {MAX_FILES} files, {MAX_FILE_MB}{' '}
        MB each
      </p>
    </div>
  );
}
