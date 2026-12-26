import { useMutation } from '@tanstack/react-query';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  Link2,
  Loader2,
  Maximize2,
  Minimize2,
  Paperclip,
  ShieldAlert,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useDropzone } from 'react-dropzone';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { ErrorNote } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { defangText, extractPreview } from '@/lib/precheck';
import { preloadPath } from '@/lib/preload';
import { cn } from '@/lib/utils';
import { MAX_FILE_MB, MAX_FILES } from './DropZone';
import { clipboardFiles } from './clipboard';
import { FileList } from './FileList';
import { OnDeviceEstimate } from './OnDeviceEstimate';

export const MAX_TEXT = 10_000;

const PROMPTS = [
  'Paste a suspicious SMS…',
  'Paste a WhatsApp job offer…',
  'Paste a link you don’t trust…',
  'Paste an email you weren’t expecting…',
];

// Example inputs the user can load and submit themselves (no links, so nothing is fetched).
const EXAMPLES = [
  {
    label: 'Bank KYC SMS',
    text: 'Dear Customer, your SBI account will be blocked today due to pending KYC. Share the OTP sent to your mobile with our executive to avoid suspension.',
  },
  {
    label: 'Job offer',
    text: 'Congratulations! You are selected for a work-from-home data entry job, salary Rs 45,000/month. Pay Rs 1,999 registration fee today to confirm your seat. WhatsApp HR now.',
  },
  {
    label: 'Prize win',
    text: 'You have WON Rs 25,00,000 in the KBC lucky draw! To claim, pay the processing charge of Rs 4,500 by UPI within 2 hours or the prize will be cancelled.',
  },
  {
    label: 'Courier / KYC link',
    text: 'India Post: Your parcel could not be delivered due to incomplete address. Update immediately at hxxp://indiapost-verify.xyz/pay?id=9918 or package will be returned.',
  },
  {
    label: 'Digital arrest',
    text: 'URGENT: Cyber Cell & CBI notice. A parcel linked to your Aadhaar contains illegal items. Join video verification now and transfer security deposit to avoid arrest.',
  },
];

const FLAG_LABEL: Record<string, string> = {
  shortener: 'shortener',
  'ip-host': 'IP link',
  punycode: 'punycode',
  'at-trick': '@ redirect',
  'risky-tld': 'risky TLD',
  http: 'no HTTPS',
};

function RotatingPrompt({ large }: { large: boolean }) {
  const [i, setI] = useState(0);
  const reduce = useReducedMotion();
  useEffect(() => {
    if (reduce) return;
    const t = setInterval(() => setI((n) => (n + 1) % PROMPTS.length), 3200);
    return () => clearInterval(t);
  }, [reduce]);
  return (
    <span
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute left-5 top-4 text-muted-foreground/70 sm:left-6',
        large ? 'text-[19px] leading-[30px]' : 'text-[17px] leading-[28px]',
      )}
    >
      <AnimatePresence mode="wait">
        <motion.span
          key={i}
          className="inline-block"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
        >
          {PROMPTS[i]}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/** The universal scanner: paste anything and/or drop files. No type selection. */
export function Scanner({
  placeholder,
  caseId,
  size = 'default',
  className,
  initialText = '',
  initialFiles = [],
}: {
  placeholder?: string;
  /** Pre-filled content, e.g. something shared into the installed app. */
  initialText?: string;
  initialFiles?: File[];
  caseId?: string;
  /** `hero` gives the home-page scanner a taller writing area. */
  size?: 'default' | 'hero';
  className?: string;
}) {
  const [text, setText] = useState(initialText);
  const [files, setFiles] = useState<File[]>(() => initialFiles.slice(0, MAX_FILES));
  const [expanded, setExpanded] = useState(false);
  const [holdHeight, setHoldHeight] = useState<number>();
  const holderRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const reduce = useReducedMotion();
  const navigate = useNavigate();
  const tooLong = text.length > MAX_TEXT;
  const tooBig = files.some((f) => f.size > MAX_FILE_MB * 1024 * 1024);
  const empty = !text.trim() && files.length === 0;
  const large = expanded || size === 'hero';
  // The hero scanner stretches to the height of the hero section.
  const fill = expanded || size === 'hero';
  const preview = useMemo(() => extractPreview(text), [text]);

  const mutation = useMutation({
    mutationFn: () => api.analyze(text, files),
    onSuccess: ({ scanId }) => navigate(`/scan/${scanId}${caseId ? `?case=${caseId}` : ''}`),
  });
  // The estimate needs a few words; the strip also shows when links, IDs or cues are found
  const showStrip = preview.totalIndicators > 0 || text.trim().split(/\s+/).length >= 4;
  const canSubmit = !empty && !tooLong && !tooBig && !mutation.isPending;

  // The whole card is a drop target; "Attach files" opens the picker.
  const { getRootProps, getInputProps, isDragActive, open } = useDropzone({
    onDrop: (added) => setFiles((prev) => [...prev, ...added].slice(0, MAX_FILES)),
    multiple: true,
    maxFiles: MAX_FILES,
    noClick: true,
    noKeyboard: true,
    disabled: mutation.isPending,
  });

  const toggleExpanded = () => {
    if (!expanded) setHoldHeight(holderRef.current?.offsetHeight);
    setExpanded((v) => !v);
  };

  // Full screen: lock page scroll, close on Escape, keep the cursor in the text box.
  useEffect(() => {
    if (holdHeight === undefined) return; // never toggled yet: don't steal focus on load
    textRef.current?.focus({ preventScroll: true });
    if (!expanded) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [expanded, holdHeight]);

  const form = (
    <motion.form
      key={expanded ? 'full' : 'inline'}
      initial={reduce || holdHeight === undefined ? false : { opacity: 0, scale: 0.985 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
      onSubmit={(e) => {
        e.preventDefault();
        if (!canSubmit) return;
        preloadPath('/scan'); // fetch the progress and report pages while uploading
        preloadPath('/report');
        mutation.mutate();
      }}
      onPaste={(e) => {
        // Ctrl+V of a copied screenshot attaches it; pasted text behaves as usual.
        const pasted = clipboardFiles(e.clipboardData);
        if (!pasted.length || mutation.isPending) return;
        e.preventDefault();
        setFiles((prev) => [...prev, ...pasted].slice(0, MAX_FILES));
      }}
      {...getRootProps({
        role: undefined,
        className: cn(
          'surface relative flex flex-col overflow-hidden transition-[border-color,box-shadow] duration-300',
          'focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/30',
          fill && 'h-full min-h-0 flex-1',
        ),
      })}
    >
      <input {...getInputProps()} data-testid="file-input" />

      <div className="flex items-center gap-3 border-b border-foreground/10 py-2 pl-5 pr-2 sm:pl-6">
        <span className="live-dot" aria-hidden="true" />
        <span className="text-[14px] font-semibold">New check</span>
        <span className="hidden truncate text-[13px] text-muted-foreground md:inline">
          Text, links, screenshots, QR codes, PDF, Word, email
        </span>
        {text.length > 0 && (
          <div className="ml-auto flex items-center gap-1">
            {preview.urls.length > 0 && (
              <button
                type="button"
                onClick={() => setText((t) => defangText(t))}
                title="Neutralize links (https:// → hxxps://, . → [.]) before copying or sharing"
                className="flex h-8 items-center gap-1 rounded-full px-2.5 text-[12px] text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              >
                <Link2 aria-hidden="true" className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Defang</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setText('');
                textRef.current?.focus({ preventScroll: true });
              }}
              aria-label="Clear text"
              title="Clear text"
              className="flex h-8 items-center gap-1 rounded-full px-2.5 text-[12px] text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            >
              <X aria-hidden="true" className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Clear</span>
            </button>
          </div>
        )}
        <button
          type="button"
          onClick={toggleExpanded}
          aria-label={expanded ? 'Exit full screen' : 'Expand scanner to full screen'}
          title={expanded ? 'Exit full screen (Esc)' : 'Full screen'}
          className={cn(
            'group/fs flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] text-muted-foreground transition-all hover:bg-secondary hover:text-foreground active:scale-95',
            text.length === 0 && 'ml-auto',
          )}
        >
          {expanded ? (
            <Minimize2
              aria-hidden="true"
              className="h-4 w-4 transition-transform duration-300 group-hover/fs:scale-90"
            />
          ) : (
            <Maximize2
              aria-hidden="true"
              className="h-4 w-4 transition-transform duration-300 group-hover/fs:scale-110"
            />
          )}
          <span className="hidden sm:inline">{expanded ? 'Exit' : 'Full screen'}</span>
        </button>
      </div>

      <div
        className={cn(
          'relative',
          fill && 'min-h-[260px] flex-1',
          size === 'hero' && !expanded && 'lg:min-h-[320px]',
        )}
      >
        <label htmlFor="scan-text" className="sr-only">
          Text or link to check
        </label>
        <textarea
          ref={textRef}
          id="scan-text"
          rows={6}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
          placeholder={placeholder}
          aria-describedby="scan-text-count"
          className={cn(
            'block w-full bg-transparent px-5 pb-3 pt-4 outline-none placeholder:text-muted-foreground/70 sm:px-6',
            large ? 'text-[19px] leading-[30px]' : 'text-[17px] leading-[28px]',
            fill ? 'absolute inset-0 h-full resize-none pb-16' : 'min-h-[180px] resize-y',
          )}
        />
        {!placeholder && !text && <RotatingPrompt large={large} />}
        {!text && (
          <div className="absolute bottom-3 left-5 flex flex-wrap items-center gap-1.5 sm:left-6">
            <span className="mr-1 text-[12.5px] text-muted-foreground">Try an example:</span>
            {EXAMPLES.map((ex) => (
              <button
                key={ex.label}
                type="button"
                onClick={() => {
                  setText(ex.text);
                  textRef.current?.focus({ preventScroll: true });
                }}
                className="rounded-full border border-foreground/12 bg-secondary px-3 py-1 text-[12.5px] text-foreground/80 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/50 hover:bg-accent hover:text-foreground active:scale-95"
              >
                {ex.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <AnimatePresence initial={false}>
        {showStrip && (
          <motion.div
            initial={reduce ? false : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={reduce ? undefined : { opacity: 0, height: 0 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            aria-live="polite"
            className="overflow-hidden border-t border-border/70 bg-background/80"
          >
            <div className="flex flex-wrap items-center gap-1.5 px-5 py-2.5 sm:px-6">
              <span className="mr-1 inline-flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-[0.12em] text-muted-foreground">
                <Sparkles aria-hidden="true" className="h-3 w-3 text-primary" />
                Local preview
              </span>
              {preview.urls.length > 0 && (
                <span
                  className={cn(
                    'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[11px]',
                    preview.flaggedUrlCount > 0
                      ? 'border-destructive/50 bg-destructive/10 text-destructive'
                      : 'border-border bg-secondary text-foreground',
                  )}
                >
                  <Link2 aria-hidden="true" className="h-3 w-3" />
                  {preview.urls.length} link{preview.urls.length === 1 ? '' : 's'}
                  {preview.flaggedUrlCount > 0 && (
                    <>
                      {' · '}
                      {Array.from(new Set(preview.urls.flatMap((u) => u.flags)))
                        .slice(0, 2)
                        .map((f) => FLAG_LABEL[f] ?? f)
                        .join(', ')}
                    </>
                  )}
                </span>
              )}
              {preview.upiIds.length > 0 && (
                <span className="rounded-full border border-warning/50 bg-warning/10 px-2 py-0.5 font-mono text-[11px] text-warning">
                  {preview.upiIds.length} UPI ID{preview.upiIds.length === 1 ? '' : 's'}
                </span>
              )}
              {preview.phones.length > 0 && (
                <span className="rounded-full border border-border bg-secondary px-2 py-0.5 font-mono text-[11px] text-foreground">
                  {preview.phones.length} phone{preview.phones.length === 1 ? '' : 's'}
                </span>
              )}
              {preview.emails.length > 0 && (
                <span className="rounded-full border border-border bg-secondary px-2 py-0.5 font-mono text-[11px] text-foreground">
                  {preview.emails.length} email{preview.emails.length === 1 ? '' : 's'}
                </span>
              )}
              {preview.wallets.length > 0 && (
                <span className="rounded-full border border-warning/50 bg-warning/10 px-2 py-0.5 font-mono text-[11px] text-warning">
                  {preview.wallets.length} wallet{preview.wallets.length === 1 ? '' : 's'}
                </span>
              )}
              {preview.cues.slice(0, 4).map((cue) => (
                <span
                  key={cue.label}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px]',
                    cue.group === 'auth' || cue.group === 'access'
                      ? 'border-destructive/40 bg-destructive/10 text-destructive'
                      : 'border-warning/40 bg-warning/10 text-warning',
                  )}
                >
                  {cue.group === 'auth' || cue.group === 'access' ? (
                    <ShieldAlert aria-hidden="true" className="h-3 w-3" />
                  ) : (
                    <AlertTriangle aria-hidden="true" className="h-3 w-3" />
                  )}
                  {cue.label}
                </span>
              ))}
              {preview.cues.length > 4 && (
                <span className="font-mono text-[11px] text-muted-foreground">
                  +{preview.cues.length - 4} more cues
                </span>
              )}
              <OnDeviceEstimate text={text} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {(files.length > 0 || mutation.error) && (
        <div className="space-y-3 px-5 pb-3 sm:px-6">
          <FileList
            files={files}
            onRemove={(i) => setFiles((prev) => prev.filter((_, j) => j !== i))}
          />
          <ErrorNote error={mutation.error} />
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-border bg-secondary px-3 py-2.5 sm:px-4">
        <Button
          type="button"
          variant="ghost"
          onClick={open}
          disabled={mutation.isPending || files.length >= MAX_FILES}
          aria-label="Add files: screenshots, QR codes, PDFs, Word documents, emails or ZIP archives"
          className="text-muted-foreground hover:text-foreground"
        >
          <Paperclip aria-hidden="true" />
          Attach files
        </Button>
        <span className="hidden text-[12px] text-muted-foreground lg:inline">
          drop or paste (Ctrl+V) screenshots · up to {MAX_FILES}, {MAX_FILE_MB} MB each
        </span>
        <p
          id="scan-text-count"
          className={cn(
            'ml-auto font-mono text-[11.5px] tabular-nums',
            tooLong ? 'text-destructive' : 'text-muted-foreground',
          )}
        >
          {text.length.toLocaleString()} / {MAX_TEXT.toLocaleString()}
          <span className="sr-only"> characters</span>
          {tooLong && ' — too long'}
        </p>
        <Button type="submit" size="lg" className="w-full sm:w-auto" disabled={!canSubmit}>
          {mutation.isPending && <Loader2 aria-hidden="true" className="animate-spin" />}
          {mutation.isPending ? 'Uploading…' : 'Analyze Now'}
          {!mutation.isPending && (
            <ArrowRight aria-hidden="true" className="group-hover/btn:translate-x-1" />
          )}
        </Button>
      </div>

      <AnimatePresence>
        {isDragActive && (
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="pointer-events-none absolute inset-2 z-20 grid place-items-center rounded-xl border-2 border-dashed border-primary bg-card"
          >
            <span className="flex flex-col items-center gap-2 text-center">
              <Upload aria-hidden="true" className="h-7 w-7 text-primary" />
              <span className="text-[15px] font-semibold">Drop to attach</span>
              <span className="text-[12.5px] text-muted-foreground">
                Screenshots, QR codes, PDF, DOCX, .eml, ZIP
              </span>
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.form>
  );

  return (
    <div
      ref={holderRef}
      style={expanded ? { height: holdHeight } : undefined}
      className={cn(size === 'hero' && 'flex min-h-0 flex-1 flex-col', className)}
    >
      {expanded ? (
        <>
          <div
            aria-hidden="true"
            className="grid h-full place-items-center rounded-xl border border-dashed border-foreground/25 text-[13px] text-muted-foreground"
          >
            Scanner open in full screen
          </div>
          {createPortal(
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Scanner, full screen"
              initial={reduce ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              className="fixed inset-0 z-[90] bg-background p-3 sm:p-6 lg:p-12"
            >
              <div className="mx-auto h-full max-w-6xl">{form}</div>
            </motion.div>,
            document.body,
          )}
        </>
      ) : (
        form
      )}
    </div>
  );
}
