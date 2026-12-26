import { AnimatePresence, motion } from 'framer-motion';
import {
  CornerDownLeft,
  Download,
  FileSearch,
  Globe2,
  Moon,
  Network,
  ScanSearch,
  Search,
  Users,
  Wallet,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toggleTheme } from '@/hooks/useTheme';
import { downloadFile } from '@/lib/download';
import { readHistory, type HistoryEntry } from '@/lib/session';
import { cn } from '@/lib/utils';
import { EXTRA_NAV, NAV } from './nav';

const EVENT = 'detecto:palette';

// eslint-disable-next-line react-refresh/only-export-components
export function openPalette() {
  window.dispatchEvent(new Event(EVENT));
}

type Cmd = {
  id: string;
  group: 'Pages' | 'Quick actions' | 'Recent scans';
  label: string;
  hint: string;
  Icon: typeof Search;
  run: () => void;
};

/** Ctrl/Cmd+K quick navigation, actions, and recent local scans. */
export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const [recent, setRecent] = useState<HistoryEntry[]>([]);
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
      setRecent(readHistory().slice(0, 5));
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const commands: Cmd[] = useMemo(
    () => [
      {
        id: 'action-scan',
        group: 'Quick actions',
        label: 'Start a new scan',
        hint: 'Jump straight to scanner input',
        Icon: ScanSearch,
        run: () => {
          navigate('/');
          window.setTimeout(
            () => document.getElementById('scan-text')?.focus({ preventScroll: false }),
            250,
          );
        },
      },
      {
        id: 'action-explorer',
        group: 'Quick actions',
        label: 'Open threat explorer',
        hint: 'Search feeds & inspect domains',
        Icon: Globe2,
        run: () => navigate('/intelligence?tab=explorer'),
      },
      {
        id: 'action-graph',
        group: 'Quick actions',
        label: 'Open fraud graph',
        hint: 'Interactive entity-link graph',
        Icon: Network,
        run: () => navigate('/intelligence?tab=graph'),
      },
      {
        id: 'action-campaigns',
        group: 'Quick actions',
        label: 'Check scam campaigns',
        hint: 'Is a message part of a known campaign?',
        Icon: Users,
        run: () => navigate('/intelligence?tab=campaigns'),
      },
      {
        id: 'action-reputation',
        group: 'Quick actions',
        label: 'Check a UPI ID or phone number',
        hint: 'Search verified scam reports',
        Icon: Wallet,
        run: () => navigate('/safety/qr-payment'),
      },
      {
        id: 'action-export-history',
        group: 'Quick actions',
        label: 'Export local history (JSON)',
        hint: 'Download checks saved in this browser',
        Icon: Download,
        run: () =>
          downloadFile(
            JSON.stringify(readHistory(), null, 2),
            'detecto-history.json',
            'application/json',
          ),
      },
      {
        id: 'theme',
        group: 'Quick actions',
        label: 'Toggle theme',
        hint: 'Switch between dark and light',
        Icon: Moon,
        run: () => toggleTheme(),
      },
      ...recent.map((h) => ({
        id: `recent-${h.reportId}`,
        group: 'Recent scans' as const,
        label: h.label,
        hint: `${h.riskScore === null ? '—' : `${Math.round(h.riskScore)}/100`} · ${h.verdict}`,
        Icon: FileSearch,
        run: () => navigate(`/report/${h.reportId}`),
      })),
      ...[...NAV, ...EXTRA_NAV].map((n) => ({
        id: n.to,
        group: 'Pages' as const,
        label: n.label,
        hint: n.hint,
        Icon: n.Icon,
        run: () => navigate(n.to),
      })),
    ],
    [navigate, recent],
  );

  const results = commands.filter((c) =>
    `${c.label} ${c.hint} ${c.group}`.toLowerCase().includes(q.trim().toLowerCase()),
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
          className="fixed inset-0 z-[70] flex items-start justify-center px-4 pt-[12vh]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
        >
          <div
            className="absolute inset-0 bg-background/75 backdrop-blur-sm"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Jump to a page or action"
            initial={{ opacity: 0, y: -16, scale: 0.96, filter: 'blur(6px)' }}
            animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
            exit={{ opacity: 0, y: -10, scale: 0.97, filter: 'blur(4px)' }}
            transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
            className="surface relative w-full max-w-xl overflow-hidden shadow-2xl"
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
                placeholder="Jump to a page, action, or recent scan…"
                aria-label="Search commands"
                className="h-14 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted-foreground"
              />
              <span className="kbd">Esc</span>
            </div>
            <ul role="listbox" aria-label="Commands" className="max-h-[52vh] overflow-y-auto p-2">
              {results.map((c, i) => {
                const showHeader = i === 0 || results[i - 1]?.group !== c.group;
                return (
                  <li key={c.id} className="contents">
                    {showHeader && (
                      <div className="px-3 pb-1 pt-2.5 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                        {c.group}
                      </div>
                    )}
                    <div
                      role="option"
                      aria-selected={i === active}
                      onPointerEnter={() => setActive(i)}
                      onClick={() => run(c)}
                      className={cn(
                        'relative flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm',
                        i === active ? 'text-foreground' : 'text-muted-foreground',
                      )}
                    >
                      {i === active && (
                        <motion.span
                          layoutId="palette-active"
                          className="absolute inset-0 rounded-lg bg-secondary"
                          transition={{ type: 'spring', stiffness: 520, damping: 40 }}
                        />
                      )}
                      <span className="relative grid h-8 w-8 shrink-0 place-items-center rounded-lg border bg-background">
                        <c.Icon aria-hidden="true" className="h-4 w-4 text-primary" />
                      </span>
                      <span className="relative truncate font-medium">{c.label}</span>
                      <span className="relative ml-auto max-w-[42%] truncate text-xs">
                        {c.hint}
                      </span>
                      {i === active && (
                        <CornerDownLeft
                          aria-hidden="true"
                          className="relative h-3.5 w-3.5 shrink-0"
                        />
                      )}
                    </div>
                  </li>
                );
              })}
              {!results.length && (
                <li className="px-3 py-6 text-center text-sm text-muted-foreground">
                  No matches for “{q}”.
                </li>
              )}
            </ul>
            <div className="flex items-center justify-between border-t bg-secondary/40 px-5 py-2 font-mono text-[10.5px] text-muted-foreground">
              <span>↑↓ navigate · ↵ open · Esc close</span>
              <span>{results.length} commands</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
