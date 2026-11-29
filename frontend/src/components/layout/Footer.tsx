import { ArrowUpRight, PhoneCall } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Reveal } from '@/components/motion';
import { LogoMark } from './Logo';
import { EXTRA_NAV, NAV } from './nav';

export function Footer() {
  return (
    <footer className="relative mt-32 overflow-hidden border-t">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/60 to-transparent" />
      <div className="container grid gap-12 py-16 lg:grid-cols-[1.3fr_1fr_1fr_1.2fr]">
        <div className="space-y-4">
          <Link to="/" className="group inline-flex items-center gap-2.5 text-lg font-semibold">
            <LogoMark />
            Detecto
          </Link>
          <p className="max-w-xs text-sm leading-relaxed text-muted-foreground">
            Detecto — Check Before You Trust. Free and open source. Explainable fraud and scam
            analysis for messages, links, screenshots, documents and email.
          </p>
        </div>
        <div>
          <p className="eyebrow mb-4">Product</p>
          <ul className="space-y-2.5 text-sm">
            {NAV.slice(0, 4).map((n) => (
              <li key={n.to}>
                <Link
                  to={n.to}
                  className="link-underline text-muted-foreground hover:text-foreground"
                >
                  {n.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="eyebrow mb-4">Resources</p>
          <ul className="space-y-2.5 text-sm">
            {[...NAV.slice(4), ...EXTRA_NAV].map((n) => (
              <li key={n.to}>
                <Link
                  to={n.to}
                  className="link-underline text-muted-foreground hover:text-foreground"
                >
                  {n.label === 'Staff console' ? 'Staff' : n.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-2xl border bg-card/60 p-5">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <PhoneCall aria-hidden="true" className="h-4 w-4 text-destructive" />
            Lost money to a scam?
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            Lost money? Call 1930 (India cyber-fraud helpline) as soon as possible, or report it
            online.
          </p>
          <a
            href="https://cybercrime.gov.in"
            target="_blank"
            rel="noreferrer noopener"
            className="group mt-3 inline-flex items-center gap-1 text-sm font-medium text-primary"
          >
            cybercrime.gov.in
            <ArrowUpRight
              aria-hidden="true"
              className="h-3.5 w-3.5 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
            />
          </a>
        </div>
      </div>
      <Reveal y={60} className="container select-none pb-4" aria-hidden="true">
        <p className="text-fade -mb-[0.18em] text-[clamp(4.5rem,19vw,17rem)] font-semibold leading-none tracking-tightest opacity-[0.14]">
          Detecto
        </p>
      </Reveal>
      <div className="border-t">
        <div className="container flex flex-col gap-2 py-5 text-xs text-muted-foreground sm:flex-row sm:justify-between">
          <p>Final-year B.Tech project · Open source · No ads, no tracking.</p>
          <p className="font-mono">Check Before You Trust.</p>
        </div>
      </div>
    </footer>
  );
}
