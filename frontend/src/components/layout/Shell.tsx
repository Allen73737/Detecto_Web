import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useEffect, useState, type ReactNode } from 'react';
import { useLocation, useOutlet } from 'react-router-dom';
import { CursorGlow, ScrollProgress } from '@/components/motion';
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
      <div className="bg-grid mask-radial absolute inset-0" />
      <div className="absolute -left-[10%] -top-[20%] h-[60vh] w-[55vw] animate-aurora rounded-full bg-primary/[0.13] blur-[120px]" />
      <div className="absolute -right-[10%] top-[5%] h-[50vh] w-[45vw] animate-aurora rounded-full bg-cyan/[0.09] blur-[120px] [animation-delay:-7s]" />
      <div className="absolute bottom-[-25%] left-[30%] h-[50vh] w-[50vw] animate-aurora rounded-full bg-iris/[0.08] blur-[140px] [animation-delay:-14s]" />
      <div className="bg-noise absolute inset-0 opacity-[0.035] mix-blend-overlay" />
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
    <div className="relative flex min-h-screen flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[80] focus:rounded-full focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground"
      >
        Skip to content
      </a>
      <Backdrop />
      <CursorGlow />
      <ScrollProgress />
      <Header />
      <CommandPalette />
      <main id="main" className="container relative z-10 flex-1 pb-10 pt-10 sm:pt-14">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={location.pathname}
            initial={reduce ? false : { opacity: 0, y: 14, filter: 'blur(6px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            exit={reduce ? undefined : { opacity: 0, y: -10, filter: 'blur(6px)' }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          >
            <Frozen>{outlet}</Frozen>
          </motion.div>
        </AnimatePresence>
      </main>
      <Footer />
    </div>
  );
}
