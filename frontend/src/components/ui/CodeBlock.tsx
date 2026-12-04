import { AnimatePresence, motion } from 'framer-motion';
import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/lib/utils';

/** A terminal-style code panel with optional language tabs and a copy button. */
export function CodeBlock({
  tabs,
  className,
  label = 'Code example',
}: {
  tabs: { label: string; code: string }[];
  className?: string;
  label?: string;
}) {
  const [active, setActive] = useState(0);
  const [copied, setCopied] = useState(false);
  const code = tabs[active]?.code ?? '';
  const copy = () => {
    void navigator.clipboard?.writeText(code).then(
      () => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1600);
      },
      () => undefined,
    );
  };
  return (
    <figure
      aria-label={label}
      className={cn(
        'overflow-hidden rounded-xl border border-white/10 bg-[#07100c] text-[#d7f5e6]',
        className,
      )}
    >
      <div className="flex items-center gap-1 border-b border-white/10 px-3 py-2">
        <span aria-hidden="true" className="mr-2 flex gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
          <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#34d399]/70" />
        </span>
        {tabs.length > 1 ? (
          <div role="tablist" aria-label="Language" className="flex gap-1">
            {tabs.map((t, i) => (
              <button
                key={t.label}
                type="button"
                role="tab"
                aria-selected={i === active}
                onClick={() => setActive(i)}
                className={cn(
                  'relative rounded-md px-2.5 py-1 font-mono text-[12px] transition-colors',
                  i === active ? 'text-white' : 'text-white/50 hover:text-white/80',
                )}
              >
                {i === active && (
                  <motion.span
                    layoutId={`code-tab-${label}`}
                    className="absolute inset-0 rounded-md bg-white/10"
                    transition={{ type: 'spring', stiffness: 500, damping: 40 }}
                  />
                )}
                <span className="relative">{t.label}</span>
              </button>
            ))}
          </div>
        ) : (
          <span className="font-mono text-[12px] text-white/50">{tabs[0]?.label}</span>
        )}
        <button
          type="button"
          onClick={copy}
          aria-label={copied ? 'Copied' : 'Copy code'}
          className="ml-auto flex h-7 items-center gap-1.5 rounded-md px-2 font-mono text-[11.5px] text-white/60 transition-colors hover:bg-white/10 hover:text-white active:scale-95"
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={copied ? 'y' : 'n'}
              initial={{ y: 6, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -6, opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="flex items-center gap-1.5"
            >
              {copied ? (
                <>
                  <Check aria-hidden="true" className="h-3.5 w-3.5 text-[#34d399]" /> Copied
                </>
              ) : (
                <>
                  <Copy aria-hidden="true" className="h-3.5 w-3.5" /> Copy
                </>
              )}
            </motion.span>
          </AnimatePresence>
        </button>
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.pre
          key={active}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="overflow-auto p-4 font-mono text-[12.5px] leading-[1.7]"
        >
          <code>{code}</code>
        </motion.pre>
      </AnimatePresence>
    </figure>
  );
}
