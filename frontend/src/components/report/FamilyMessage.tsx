import { Check, Copy, MessageCircle, Share2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button, buttonVariants } from '@/components/ui/button';
import { familyMessage, whatsappLink } from '@/lib/familyMessage';
import type { Report } from '@/lib/types';
import { cn } from '@/lib/utils';

/** One-tap plain-language warning for family members (older relatives are frequent targets). */
export function FamilyMessage({ report }: { report: Report }) {
  const text = useMemo(() => familyMessage(report), [report]);
  const [copied, setCopied] = useState(false);
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_auto] lg:items-start">
      <pre
        aria-label="Message preview"
        className="whitespace-pre-wrap rounded-lg border bg-background p-4 font-sans text-[14px] leading-relaxed"
      >
        {text}
      </pre>
      <div className="flex flex-wrap gap-2 lg:w-48 lg:flex-col">
        <a
          href={whatsappLink(text)}
          target="_blank"
          rel="noreferrer noopener"
          className={cn(buttonVariants(), 'group')}
        >
          <MessageCircle aria-hidden="true" className="group-hover:-rotate-6" />
          Send on WhatsApp
        </a>
        {canShare && (
          <Button
            variant="outline"
            onClick={() => navigator.share({ text }).catch(() => undefined)}
          >
            <Share2 aria-hidden="true" />
            Share…
          </Button>
        )}
        <Button variant="outline" onClick={copy} aria-live="polite">
          {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          {copied ? 'Copied' : 'Copy message'}
        </Button>
      </div>
    </div>
  );
}
