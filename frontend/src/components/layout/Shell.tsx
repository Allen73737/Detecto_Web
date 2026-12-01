import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useEffect, useState, type ReactNode } from 'react';
import { useLocation, useOutlet } from 'react-router-dom';
import { CommandPalette } from './CommandPalette';
import { Footer } from './Footer';
import { Header } from './Header';

/** Keeps the outgoing page rendered while it animates out. */
function Frozen({ children }: { children: ReactNode }) {
  const [el] = useState(children);
  return <>{el}</>;
}

function Backdrop() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="bg-noise absolute inset-0 opacity-[var(--paper-grain)] mix-blend-multiply dark:mix-blend-screen" />
    </div>
  );
}

export function Shell() {
  const location = useLocation();
  const outlet = useOutlet();
  const reduce = useReducedMotion();

  useEffect(() => {
    if (!location.hash) window.scrollTo?.({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [location.pathname, location.hash]);

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-clip">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[80] focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground"
      >
        Skip to content
      </a>
      <Backdrop />
      <Header />
      <CommandPalette />
      <main id="main" className="container relative z-10 flex-1 pb-6 pt-6 sm:pt-8">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={location.pathname}
            initial={reduce ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? undefined : { opacity: 0, y: -6 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          >
            <Frozen>{outlet}</Frozen>
          </motion.div>
        </AnimatePresence>
      </main>
      <Footer />
    </div>
  );
}
