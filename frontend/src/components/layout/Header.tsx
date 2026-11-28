import { ShieldCheck } from 'lucide-react';
import { Link, NavLink } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { StatusIndicator } from './StatusIndicator';

const NAV = [
  { to: '/', label: 'Scan' },
  { to: '/history', label: 'History' },
  { to: '/about', label: 'About' },
  { to: '/privacy', label: 'Privacy' },
];

export function Header() {
  return (
    <header className="border-b">
      <div className="container flex flex-wrap items-center justify-between gap-3 py-4">
        <Link to="/" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
          <ShieldCheck aria-hidden="true" className="h-6 w-6 text-primary" />
          Detecto
        </Link>
        <nav aria-label="Main" className="flex items-center gap-1 text-sm">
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
        <StatusIndicator />
      </div>
    </header>
  );
}
