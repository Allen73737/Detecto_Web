import { useMutation } from '@tanstack/react-query';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Loader2, ScanSearch, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Magnetic } from '@/components/motion';
import { Button } from '@/components/ui/button';
import { ErrorNote } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import { DropZone, MAX_FILE_MB, MAX_FILES } from './DropZone';
import { FileList } from './FileList';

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
];

function CountRing({ value, max }: { value: number; max: number }) {
  const pct = Math.min(1, value / max);
  const r = 7;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 18 18" aria-hidden="true" className="h-4 w-4 -rotate-90">
      <circle cx="9" cy="9" r={r} fill="none" stroke="hsl(var(--border))" strokeWidth="2" />
      <motion.circle
        cx="9"
        cy="9"
        r={r}
        fill="none"
        stroke={value > max ? 'hsl(var(--destructive))' : 'hsl(var(--primary))'}
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray={c}
        animate={{ strokeDashoffset: c * (1 - pct) }}
        transition={{ type: 'spring', stiffness: 200, damping: 30 }}
      />
    </svg>
  );
}

function RotatingPrompt() {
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
      className="pointer-events-none absolute left-5 top-5 text-[17px] text-muted-foreground/70"
    >
      <AnimatePresence mode="wait">
        <motion.span
          key={i}
          className="inline-block"
          initial={{ opacity: 0, y: 10, filter: 'blur(4px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          exit={{ opacity: 0, y: -10, filter: 'blur(4px)' }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
        >
          {PROMPTS[i]}
        </motion.span>
      </AnimatePresence>
      <span className="ml-0.5 inline-block h-[1.1em] w-px translate-y-[3px] animate-blink bg-primary" />
    </span>
  );
}

/** The universal scanner: paste anything and/or drop files. No type selection. */
export function Scanner({ placeholder, caseId }: { placeholder?: string; caseId?: string }) {
  const [text, setText] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [focused, setFocused] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const navigate = useNavigate();
  const tooLong = text.length > MAX_TEXT;
  const tooBig = files.some((f) => f.size > MAX_FILE_MB * 1024 * 1024);
  const empty = !text.trim() && files.length === 0;

  const mutation = useMutation({
    mutationFn: () => api.analyze(text, files),
    onSuccess: ({ scanId }) => navigate(`/scan/${scanId}${caseId ? `?case=${caseId}` : ''}`),
  });
  const canSubmit = !empty && !tooLong && !tooBig && !mutation.isPending;

  return (
    <form
      ref={formRef}
      onSubmit={(e) => {
        e.preventDefault();
        if (canSubmit) mutation.mutate();
      }}
      className={cn(
        'border-beam relative rounded-[28px] border bg-card/80 shadow-lift backdrop-blur-xl transition-shadow duration-500',
        focused && 'shadow-glow',
      )}
    >
      <div className="flex items-center gap-2 border-b px-5 py-3">
        <span className="flex gap-1.5" aria-hidden="true">
          <span className="h-2.5 w-2.5 rounded-full bg-destructive/70" />
          <span className="h-2.5 w-2.5 rounded-full bg-warning/70" />
          <span className="h-2.5 w-2.5 rounded-full bg-primary/70" />
        </span>
        <span className="ml-2 font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
          New check
        </span>
        <span className="ml-auto hidden items-center gap-1 text-[11px] text-muted-foreground sm:flex">
          <span className="kbd">Ctrl</span>
          <span className="kbd">↵</span>
          to analyze
        </span>
      </div>

      <div className="relative">
        <label htmlFor="scan-text" className="sr-only">
          Text or link to check
        </label>
        <textarea
          id="scan-text"
          rows={6}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              formRef.current?.requestSubmit();
            }
          }}
          placeholder={placeholder}
          aria-describedby="scan-text-count"
          className="block min-h-[180px] w-full resize-y bg-transparent px-5 pt-5 text-[17px] leading-relaxed outline-none placeholder:text-muted-foreground/70"
        />
        {!placeholder && !text && <RotatingPrompt />}
      </div>

      <div className="flex flex-wrap items-center gap-2 px-5 pb-4">
        <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
          <Sparkles aria-hidden="true" className="h-3 w-3 text-primary" />
          Try an example:
        </span>
        {EXAMPLES.map((ex) => (
          <motion.button
            key={ex.label}
            type="button"
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => setText(ex.text)}
            className="rounded-full border bg-background/50 px-3 py-1 text-[12px] text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
          >
            {ex.label}
          </motion.button>
        ))}
        <p
          id="scan-text-count"
          className={cn(
            'ml-auto flex items-center gap-2 font-mono text-[11px] tabular-nums',
            tooLong ? 'text-destructive' : 'text-muted-foreground',
          )}
        >
          <CountRing value={text.length} max={MAX_TEXT} />
          {text.length.toLocaleString()} / {MAX_TEXT.toLocaleString()} characters
          {tooLong && ' — too long'}
        </p>
      </div>

      <div className="space-y-3 border-t p-4">
        <DropZone
          disabled={mutation.isPending}
          onFiles={(added) => setFiles((prev) => [...prev, ...added].slice(0, MAX_FILES))}
        />
        <FileList
          files={files}
          onRemove={(i) => setFiles((prev) => prev.filter((_, j) => j !== i))}
        />
        <ErrorNote error={mutation.error} />
      </div>

      <div className="flex flex-col gap-3 border-t px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-[12px] leading-snug text-muted-foreground">
          No login. Uploads are deleted right after analysis.
        </p>
        <Magnetic strength={0.18} className="w-full sm:w-auto">
          <Button type="submit" size="lg" className="w-full sm:w-auto" disabled={!canSubmit}>
            {mutation.isPending ? (
              <Loader2 aria-hidden="true" className="animate-spin" />
            ) : (
              <ScanSearch aria-hidden="true" />
            )}
            {mutation.isPending ? 'Uploading…' : 'Analyze Now'}
            {!mutation.isPending && (
              <ArrowRight aria-hidden="true" className="group-hover/btn:translate-x-1" />
            )}
          </Button>
        </Magnetic>
      </div>
    </form>
  );
}
