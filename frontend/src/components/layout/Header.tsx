import { AnimatePresence, motion, useMotionValueEvent, useScroll } from 'framer-motion';
import { Menu, Moon, Search, Sun, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { toggleTheme, useTheme } from '@/hooks/useTheme';
import { cn } from '@/lib/utils';
import { openPalette } from './CommandPalette';
import { LogoMark } from './Logo';
import { NAV } from './nav';
import { StatusIndicator } from './StatusIndicator';

function ThemeToggle() {
  const theme = useTheme();
  const dark = theme === 'dark';
  return (
    <Button
      variant="ghost"
      size="icon"
      className="overflow-hidden rounded-full"
      aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
      onClick={(e) => toggleTheme({ x: e.clientX, y: e.clientY })}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={theme}
          initial={{ y: -18, rotate: -90, opacity: 0 }}
          animate={{ y: 0, rotate: 0, opacity: 1 }}
          exit={{ y: 18, rotate: 90, opacity: 0 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="grid place-items-center"
        >
          {dark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
        </motion.span>
      </AnimatePresence>
    </Button>
  );
}

export function Header() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [hovered, setHovered] = useState<string | null>(null);
  const location = useLocation();
  const { scrollY } = useScroll();
  useMotionValueEvent(scrollY, 'change', (v) => setScrolled(v > 12));
  useEffect(() => setOpen(false), [location.pathname]);

  return (
    <header className="sticky top-0 z-50 px-3 pt-3 sm:px-4">
      <motion.div
        initial={{ y: -24, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
        className={cn(
          'mx-auto flex max-w-[1400px] items-center gap-3 rounded-full border px-3 py-2 transition-all duration-500 ease-out-expo sm:px-4',
          scrolled ? 'glass border-border/80 shadow-lift' : 'border-transparent bg-transparent',
        )}
      >
        <Link
          to="/"
          className="group flex items-center gap-2.5 rounded-full pr-2 text-[17px] font-semibold tracking-[-0.03em]"
        >
          <LogoMark />
          <span>Detecto</span>
        </Link>

        <nav
          id="main-nav"
          aria-label="Main"
          className="ml-4 hidden items-center lg:flex"
          onPointerLeave={() => setHovered(null)}
        >
          {NAV.map(({ to, label }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              onPointerEnter={() => setHovered(to)}
              className={({ isActive }) =>
                cn(
                  'relative rounded-full px-3.5 py-2 text-[13.5px] font-medium transition-colors duration-300',
                  isActive ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
                )
              }
            >
              {({ isActive }) => (
                <>
                  {hovered === to && (
                    <motion.span
                      layoutId="nav-hover"
                      className="absolute inset-0 rounded-full bg-secondary/80"
                      transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                    />
                  )}
                  <span className="relative">{label}</span>
                  {isActive && (
                    <motion.span
                      layoutId="nav-active"
                      className="absolute inset-x-3 -bottom-[3px] h-[2px] rounded-full bg-gradient-to-r from-primary to-cyan"
                      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    />
                  )}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={openPalette}
            className="group hidden h-9 items-center gap-2 rounded-full border bg-card/50 pl-3 pr-1.5 text-[13px] text-muted-foreground transition-all duration-300 hover:border-primary/40 hover:text-foreground md:flex"
          >
            <Search
              aria-hidden="true"
              className="h-3.5 w-3.5 transition-transform duration-300 group-hover:scale-110"
            />
            <span>Jump to…</span>
            <span className="kbd ml-3">Ctrl K</span>
          </button>
          <StatusIndicator />
          <ThemeToggle />
          <Button
            variant="ghost"
            size="icon"
            className="rounded-full lg:hidden"
            aria-label="Menu"
            aria-expanded={open}
            aria-controls="mobile-nav"
            onClick={() => setOpen(!open)}
          >
            {open ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
          </Button>
        </div>
      </motion.div>

      <AnimatePresence>
        {open && (
          <motion.nav
            id="mobile-nav"
            aria-label="Main mobile"
            initial={{ opacity: 0, y: -12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.98 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            className="glass mx-auto mt-2 max-w-[1400px] origin-top rounded-3xl p-2 shadow-lift lg:hidden"
          >
            {NAV.map(({ to, label, Icon, hint }, i) => (
              <motion.div
                key={to}
                initial={{ opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.03 * i, duration: 0.35 }}
              >
                <NavLink
                  to={to}
                  end={to === '/'}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-3 rounded-2xl px-4 py-3 transition-colors',
                      isActive ? 'bg-secondary text-foreground' : 'text-muted-foreground',
                    )
                  }
                >
                  <Icon aria-hidden="true" className="h-4 w-4 text-primary" />
                  <span className="font-medium">{label}</span>
                  <span className="ml-auto text-xs text-muted-foreground">{hint}</span>
                </NavLink>
              </motion.div>
            ))}
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}
