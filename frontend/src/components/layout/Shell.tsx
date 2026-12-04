import {
  AnimatePresence,
  motion,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
} from 'framer-motion';
import { ArrowUp } from 'lucide-react';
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

/** A thin emerald line that sweeps across the top of the window on every page change. */
function RouteBar({ path }: { path: string }) {
  const reduce = useReducedMotion();
  if (reduce) return null;
  return (
    <motion.div
      key={path}
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 top-0 z-[70] h-[3px] origin-left bg-primary"
      initial={{ scaleX: 0, opacity: 1 }}
      animate={{ scaleX: 1, opacity: [1, 1, 0] }}
      transition={{
        scaleX: { duration: 0.6, ease: [0.16, 1, 0.3, 1] },
        opacity: { duration: 0.9, times: [0, 0.7, 1] },
      }}
    />
  );
}

/** Back to top: appears after scrolling, its ring shows how far down the page you are. */
function BackToTop() {
  const { scrollY, scrollYProgress } = useScroll();
  const [show, setShow] = useState(false);
  useMotionValueEvent(scrollY, 'change', (v) => setShow(v > 700));
  return (
    <AnimatePresence>
      {show && (
        <motion.button
          type="button"
          aria-label="Back to top"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          initial={{ opacity: 0, scale: 0.6, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.6, y: 12 }}
          whileHover={{ y: -3 }}
          whileTap={{ scale: 0.92 }}
          className="group fixed bottom-5 right-5 z-[60] grid h-12 w-12 place-items-center rounded-full border border-border bg-card text-foreground shadow-lg sm:bottom-8 sm:right-8"
        >
          <svg viewBox="0 0 48 48" aria-hidden="true" className="absolute inset-0 -rotate-90">
            <motion.circle
              cx="24"
              cy="24"
              r="22"
              fill="none"
              stroke="hsl(var(--primary))"
              strokeWidth="2"
              style={{ pathLength: scrollYProgress }}
            />
          </svg>
          <ArrowUp
            aria-hidden="true"
            className="h-4 w-4 transition-transform duration-300 group-hover:-translate-y-0.5"
          />
        </motion.button>
      )}
    </AnimatePresence>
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
      <RouteBar path={location.pathname} />
      <Header />
      <CommandPalette />
      <main id="main" className="container relative z-10 flex-1 pb-6 pt-6 sm:pt-8">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={location.pathname}
            initial={reduce ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? undefined : { opacity: 0, y: -8 }}
            transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          >
            <Frozen>{outlet}</Frozen>
          </motion.div>
        </AnimatePresence>
      </main>
      <BackToTop />
      <Footer />
    </div>
  );
}
