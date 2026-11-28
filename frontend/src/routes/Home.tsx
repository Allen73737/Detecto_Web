import { Construction, Lock } from 'lucide-react';
import { Link } from 'react-router-dom';

export function Home() {
  return (
    <section aria-labelledby="hero-title" className="mx-auto max-w-3xl">
      <h1 id="hero-title" className="text-4xl font-bold tracking-tight sm:text-5xl">
        Check Before You Trust.
      </h1>
      <p className="mt-4 text-lg text-muted-foreground">
        Paste a message, a link, or drop in a screenshot or document. Detecto works out what it is
        and explains what looks suspicious, why, and what to do next.
      </p>

      <div className="mt-8 rounded-lg border border-dashed bg-card p-8 text-center">
        <p className="inline-flex items-center gap-2 text-sm font-medium text-warning">
          <Construction aria-hidden="true" className="h-4 w-4" />
          Scanner in development — arrives in Phase 1
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          No analysis runs yet. This build only verifies that the services are connected (see the
          status indicator above).
        </p>
      </div>

      <p className="mt-6 flex items-start gap-2 text-sm text-muted-foreground">
        <Lock aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <span>
          No login required. Submissions will be processed temporarily and deleted automatically.{' '}
          <Link to="/privacy" className="text-foreground underline underline-offset-4">
            Read the privacy notice
          </Link>
          .
        </span>
      </p>
    </section>
  );
}
