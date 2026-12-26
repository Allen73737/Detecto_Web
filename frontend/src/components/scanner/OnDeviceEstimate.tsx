import { Cpu } from 'lucide-react';
import { useEffect, useState } from 'react';
import { loadStudent, localEstimate } from '@/lib/student';
import { cn } from '@/lib/utils';

/** Live estimate from the distilled model running in this browser; nothing is sent anywhere. */
export function OnDeviceEstimate({ text }: { text: string }) {
  const [p, setP] = useState<number | null>(null);
  useEffect(() => {
    if (text.trim().split(/\s+/).length < 4) {
      setP(null);
      return;
    }
    let live = true;
    const timer = setTimeout(() => {
      void loadStudent().then((model) => {
        if (live) setP(model ? localEstimate(model, text) : null);
      });
    }, 300);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [text]);
  if (p === null) return null;
  const pct = Math.round(p * 100);
  const high = pct >= 50;
  return (
    <span
      title="A small copy of Detecto's fraud model running in your browser; nothing is sent. Wording only: links, files and senders are checked when you press Analyze Now. A low number is not proof that a message is safe."
      className={cn(
        'ml-auto inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[11px]',
        high
          ? 'border-destructive/50 bg-destructive/10 text-destructive'
          : 'border-border bg-secondary text-foreground',
      )}
    >
      <Cpu aria-hidden="true" className="h-3 w-3" />
      On-device: {pct}% {high ? 'likely fraud' : '(wording only)'}
    </span>
  );
}
