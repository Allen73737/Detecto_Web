import { AnimatePresence, motion, useMotionValueEvent, useScroll } from 'framer-motion';
import { ArrowRight, Download, Menu, Moon, PhoneCall, Search, Sun, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useInstallPrompt } from '@/hooks/useInstallPrompt';
import { toggleTheme, useTheme } from '@/hooks/useTheme';
import { preloadPath } from '@/lib/preload';
import { cn } from '@/lib/utils';
import { openPalette } from './CommandPalette';
import { LogoMark, Wordmark } from './Logo';
import { NAV } from './nav';
import { StatusIndicator } from './StatusIndicator';

function ThemeToggle() {
  const theme = useTheme();
  const dark = theme === 'dark';
  return (
    <Button
      variant="ghost"
      size="icon"
      className="overflow-hidden"
      aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
      onClick={(e) => toggleTheme({ x: e.clientX, y: e.clientY })}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={theme}
          initial={{ y: -18, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 18, opacity: 0 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          className="grid place-items-center"
        >
          {dark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
        </motion.span>
      </AnimatePresence>
    </Button>
  );
}

/** Shown only when the browser offers to install Detecto as an app. */
function InstallButton() {
  const install = useInstallPrompt();
  if (!install) return null;
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Install the Detecto app"
      title="Install app: share messages and screenshots straight to Detecto"
      onClick={install}
    >
      <Download aria-hidden="true" />
    </Button>
  );
}

/** Goes to the scanner and puts the cursor in it, from any page. */
function useStartCheck() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  return () => {
    const focus = () => document.getElementById('scan-text')?.focus({ preventScroll: true });
    if (pathname === '/') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      focus();
    } else {
      navigate('/');
      setTimeout(focus, 450);
    }
  };
}

export function Header() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [hovered, setHovered] = useState<string | null>(null);
  const location = useLocation();
  const startCheck = useStartCheck();
  const { scrollY } = useScroll();
  useMotionValueEvent(scrollY, 'change', (v) => setScrolled(v > 12));
  useEffect(() => setOpen(false), [location.pathname]);

  return (
    <header
      className={cn(
        'sticky top-0 z-50 border-b border-border bg-background transition-shadow duration-500 print:hidden',
        scrolled ? 'shadow-[0_10px_30px_-20px_rgb(0_0_0/0.6)]' : 'shadow-none',
      )}
    >
      <div
        className={cn(
          'container flex items-center gap-3 transition-[height] duration-500 ease-out-expo',
          scrolled ? 'h-[60px]' : 'h-[72px]',
        )}
      >
        <Link to="/" className="group flex shrink-0 items-center gap-2.5" aria-label="Detecto home">
          <LogoMark idle className="h-9 w-9" />
          <Wordmark />
        </Link>

        <nav
          id="main-nav"
          aria-label="Main"
          className="ml-4 hidden items-center gap-0.5 xl:flex 2xl:ml-10"
          onPointerLeave={() => setHovered(null)}
        >
          {NAV.map(({ to, label }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              onPointerEnter={() => {
                setHovered(to);
                preloadPath(to);
              }}
              onFocus={() => preloadPath(to)}
              className={({ isActive }) =>
                cn(
                  'relative rounded-lg px-4 py-2 text-[15px] font-medium tracking-[-0.01em] transition-[color,background-color,transform] duration-200 active:scale-95',
                  isActive ? 'text-foreground' : 'text-foreground/65 hover:text-foreground',
                )
              }
            >
              {({ isActive }) => (
                <>
                  {hovered === to && !isActive && (
                    <motion.span
                      layoutId="nav-hover"
                      aria-hidden="true"
                      className="absolute inset-0 rounded-lg bg-secondary"
                      transition={{ type: 'spring', stiffness: 450, damping: 36 }}
                    />
                  )}
                  {isActive && (
                    <motion.span
                      layoutId="nav-active"
                      aria-hidden="true"
                      className="absolute inset-0 rounded-lg border border-primary/35 bg-accent"
                      transition={{ type: 'spring', stiffness: 500, damping: 40 }}
                    />
                  )}
                  <span className="relative">{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={openPalette}
            aria-label="Search pages and actions"
            className="group flex h-10 items-center gap-2 rounded-lg border border-border bg-card px-3.5 text-[14px] text-muted-foreground transition-all duration-300 hover:border-primary/40 hover:text-foreground active:scale-95"
          >
            <Search
              aria-hidden="true"
              className="h-4 w-4 transition-transform duration-300 group-hover:-rotate-12"
            />
            <span className="hidden 2xl:inline">Search</span>
            <span className="kbd ml-3 hidden 2xl:inline-flex">Ctrl K</span>
          </button>
          <span className="hidden md:block">
            <StatusIndicator />
          </span>
          <InstallButton />
          <ThemeToggle />
          <Button onClick={startCheck} className="hidden h-10 px-5 text-[14px] sm:inline-flex">
            New check
            <ArrowRight aria-hidden="true" className="group-hover/btn:translate-x-0.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="xl:hidden"
            aria-label="Menu"
            aria-expanded={open}
            aria-controls="mobile-nav"
            onClick={() => setOpen(!open)}
          >
            {open ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
          </Button>
        </div>
      </div>

      <AnimatePresence>
        {open && (
          <motion.nav
            id="mobile-nav"
            aria-label="Main mobile"
            initial={{ clipPath: 'inset(0 0 100% 0)' }}
            animate={{ clipPath: 'inset(0 0 0% 0)' }}
            exit={{ clipPath: 'inset(0 0 100% 0)' }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            className="absolute inset-x-0 top-full max-h-[calc(100dvh-60px)] overflow-y-auto border-b border-border bg-background xl:hidden"
          >
            <ul className="container grid gap-x-8 py-2 sm:grid-cols-2">
              {NAV.map(({ to, label, Icon, hint }, i) => (
                <motion.li
                  key={to}
                  initial={{ opacity: 0, x: -14 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.04 * i + 0.1, duration: 0.35 }}
                  className="border-b border-foreground/10"
                >
                  <NavLink
                    to={to}
                    end={to === '/'}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center gap-4 py-3.5 transition-colors',
                        isActive
                          ? 'text-foreground'
                          : 'text-muted-foreground hover:text-foreground',
                      )
                    }
                  >
                    <Icon aria-hidden="true" className="h-5 w-5 text-primary" />
                    <span>
                      <span className="display block text-2xl font-bold leading-none">{label}</span>
                      <span className="mt-1 block text-[13px]">{hint}</span>
                    </span>
                  </NavLink>
                </motion.li>
              ))}
            </ul>
            <div className="container flex flex-wrap items-center gap-3 pb-5 pt-2">
              <Button onClick={startCheck} className="sm:hidden">
                New check
                <ArrowRight aria-hidden="true" />
              </Button>
              <a
                href="tel:1930"
                className="inline-flex items-center gap-2 text-[14px] font-medium text-destructive"
              >
                <PhoneCall aria-hidden="true" className="h-4 w-4" />
                Lost money? Call 1930
              </a>
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}
