import { AnimatePresence, motion } from 'framer-motion';
import { CornerDownLeft, Moon, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toggleTheme } from '@/hooks/useTheme';
import { cn } from '@/lib/utils';
import { EXTRA_NAV, NAV } from './nav';

const EVENT = 'detecto:palette';

// eslint-disable-next-line react-refresh/only-export-components
export function openPalette() {
  window.dispatchEvent(new Event(EVENT));
}

type Cmd = { id: string; label: string; hint: string; Icon: typeof Search; run: () => void };

/** Ctrl/Cmd+K quick navigation. */
export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener('keydown', onKey);
    window.addEventListener(EVENT, onOpen);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener(EVENT, onOpen);
    };
  }, []);

  useEffect(() => {
    if (open) {
      setQ('');
      setActive(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const commands: Cmd[] = useMemo(
    () => [
      ...[...NAV, ...EXTRA_NAV].map((n) => ({
        id: n.to,
        label: n.label,
        hint: n.hint,
        Icon: n.Icon,
        run: () => navigate(n.to),
      })),
      {
        id: 'theme',
        label: 'Toggle theme',
        hint: 'Switch between dark and light',
        Icon: Moon,
        run: () => toggleTheme(),
      },
    ],
    [navigate],
  );
  const results = commands.filter((c) =>
    `${c.label} ${c.hint}`.toLowerCase().includes(q.trim().toLowerCase()),
  );

  function run(c: Cmd | undefined) {
    if (!c) return;
    setOpen(false);
    c.run();
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[70] flex items-start justify-center px-4 pt-[14vh]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
        >
          <div
            className="absolute inset-0 bg-background/60 backdrop-blur-md"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Jump to a page"
            initial={{ opacity: 0, y: -16, scale: 0.96, filter: 'blur(6px)' }}
            animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
            exit={{ opacity: 0, y: -10, scale: 0.97, filter: 'blur(4px)' }}
            transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
            className="glass relative w-full max-w-xl overflow-hidden rounded-3xl shadow-lift"
            onKeyDown={(e) => {
              if (e.key === 'Escape') setOpen(false);
              else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActive((a) => Math.min(results.length - 1, a + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActive((a) => Math.max(0, a - 1));
              } else if (e.key === 'Enter') run(results[active]);
            }}
          >
            <div className="flex items-center gap-3 border-b px-5">
              <Search aria-hidden="true" className="h-4 w-4 text-muted-foreground" />
              <input
                ref={inputRef}
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setActive(0);
                }}
                placeholder="Where do you want to go?"
                aria-label="Search pages"
                className="h-14 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted-foreground"
              />
              <span className="kbd">Esc</span>
            </div>
            <ul role="listbox" aria-label="Pages" className="max-h-[50vh] overflow-y-auto p-2">
              {results.map((c, i) => (
                <li
                  key={c.id}
                  role="option"
                  aria-selected={i === active}
                  onPointerEnter={() => setActive(i)}
                  onClick={() => run(c)}
                  className={cn(
                    'relative flex cursor-pointer items-center gap-3 rounded-2xl px-3 py-2.5 text-sm',
                    i === active ? 'text-foreground' : 'text-muted-foreground',
                  )}
                >
                  {i === active && (
                    <motion.span
                      layoutId="palette-active"
                      className="absolute inset-0 rounded-2xl bg-secondary"
                      transition={{ type: 'spring', stiffness: 520, damping: 40 }}
                    />
                  )}
                  <span className="relative grid h-8 w-8 place-items-center rounded-xl border bg-background/60">
                    <c.Icon aria-hidden="true" className="h-4 w-4 text-primary" />
                  </span>
                  <span className="relative font-medium">{c.label}</span>
                  <span className="relative ml-auto truncate text-xs">{c.hint}</span>
                  {i === active && (
                    <CornerDownLeft aria-hidden="true" className="relative h-3.5 w-3.5" />
                  )}
                </li>
              ))}
              {!results.length && (
                <li className="px-3 py-6 text-center text-sm text-muted-foreground">
                  Nothing matches “{q}”.
                </li>
              )}
            </ul>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
