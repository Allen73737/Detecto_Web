import { Menu, Moon, ShieldCheck, Sun } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { StatusIndicator } from './StatusIndicator';

const NAV = [
  { to: '/', label: 'Scan' },
  { to: '/safety', label: 'Safety' },
  { to: '/cases', label: 'Investigations' },
  { to: '/intelligence', label: 'Intelligence' },
  { to: '/history', label: 'History' },
  { to: '/developers', label: 'API' },
  { to: '/about', label: 'About' },
];

function useTheme() {
  const [dark, setDark] = useState(() => {
    try {
      return localStorage.getItem('detecto.theme') !== 'light';
    } catch {
      return true;
    }
  });
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    try {
      localStorage.setItem('detecto.theme', dark ? 'dark' : 'light');
    } catch {
      /* ignore */
    }
  }, [dark]);
  return [dark, setDark] as const;
}

export function Header() {
  const [dark, setDark] = useTheme();
  const [open, setOpen] = useState(false);
  const location = useLocation();
  useEffect(() => setOpen(false), [location.pathname]);

  return (
    <header className="border-b">
      <div className="container flex flex-wrap items-center justify-between gap-3 py-3">
        <Link to="/" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
          <ShieldCheck aria-hidden="true" className="h-6 w-6 text-primary" />
          Detecto
        </Link>
        <div className="flex items-center gap-2 lg:order-last">
          <StatusIndicator />
          <Button
            variant="ghost"
            size="icon"
            aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
            onClick={() => setDark(!dark)}
          >
            {dark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            aria-label="Menu"
            aria-expanded={open}
            aria-controls="main-nav"
            onClick={() => setOpen(!open)}
          >
            <Menu aria-hidden="true" />
          </Button>
        </div>
        <nav
          id="main-nav"
          aria-label="Main"
          className={cn(
            'w-full flex-col gap-1 text-sm lg:flex lg:w-auto lg:flex-row',
            open ? 'flex' : 'hidden',
          )}
        >
          {NAV.map(({ to, label }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                cn(
                  'rounded-md px-3 py-2 text-muted-foreground hover:text-foreground',
                  isActive && 'text-foreground',
                )
              }
            >
              {label}
            </NavLink>
          ))}
        </nav>
      </div>
    </header>
  );
}
