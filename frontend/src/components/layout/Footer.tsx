import { ArrowUpRight, PhoneCall } from 'lucide-react';
import { Link } from 'react-router-dom';
import { LogoMark, Wordmark } from './Logo';
import { EXTRA_NAV, NAV } from './nav';

export function Footer() {
  return (
    <footer className="relative mt-20 overflow-hidden bg-foreground text-background">
      <div className="container grid gap-10 py-12 lg:grid-cols-[1.3fr_1fr_1fr_1.3fr]">
        <div className="space-y-4">
          <Link to="/" className="group inline-flex items-center gap-2.5">
            <LogoMark inverted className="h-10 w-10" />
            <Wordmark className="text-[28px]" dotClassName="text-[hsl(var(--signal-on-ink))]" />
          </Link>
          <p className="max-w-xs text-sm leading-relaxed text-background/65">
            Detecto — Check Before You Trust. Free and open source. Explainable fraud and scam
            analysis for messages, links, screenshots, documents and email.
          </p>
        </div>
        <div>
          <p className="eyebrow mb-4 text-background/50">Product</p>
          <ul className="space-y-2.5 text-sm">
            {NAV.slice(0, 4).map((n) => (
              <li key={n.to}>
                <Link to={n.to} className="link-underline text-background/75 hover:text-background">
                  {n.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="eyebrow mb-4 text-background/50">Resources</p>
          <ul className="space-y-2.5 text-sm">
            {[...NAV.slice(4), ...EXTRA_NAV].map((n) => (
              <li key={n.to}>
                <Link to={n.to} className="link-underline text-background/75 hover:text-background">
                  {n.label === 'Staff console' ? 'Staff' : n.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div className="relative border border-background/25 p-5">
          <span className="absolute -top-2.5 left-4 bg-foreground px-2 font-mono text-[10px] uppercase tracking-[0.16em] text-destructive">
            Emergency
          </span>
          <p className="flex items-center gap-2 text-sm font-semibold">
            <PhoneCall aria-hidden="true" className="h-4 w-4 text-destructive" />
            Lost money to a scam?
          </p>
          <p className="mt-2 text-sm text-background/65">
            Lost money? Call 1930 (India cyber-fraud helpline) as soon as possible, or report it
            online.
          </p>
          <a
            href="https://cybercrime.gov.in"
            target="_blank"
            rel="noreferrer noopener"
            className="group mt-3 inline-flex items-center gap-1 font-mono text-sm font-medium text-background underline decoration-background/30 underline-offset-4 hover:decoration-background"
          >
            cybercrime.gov.in
            <ArrowUpRight
              aria-hidden="true"
              className="h-3.5 w-3.5 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
            />
          </a>
        </div>
      </div>
      <div className="border-t border-background/15">
        <div className="container flex flex-col gap-2 py-5 font-mono text-[11px] uppercase tracking-[0.1em] text-background/55 sm:flex-row sm:justify-between">
          <p>Final-year B.Tech project · Open source · No ads, no tracking.</p>
          <p>Check Before You Trust.</p>
        </div>
      </div>
    </footer>
  );
}
