import { Link } from 'react-router-dom';

export function Footer() {
  return (
    <footer className="mt-16 border-t">
      <div className="container flex flex-col gap-2 py-6 text-sm text-muted-foreground sm:flex-row sm:justify-between">
        <p>
          Detecto — Check Before You Trust. Free and open source. Lost money? Call 1930 or visit
          cybercrime.gov.in.
        </p>
        <p className="flex gap-4">
          <Link to="/privacy" className="underline-offset-4 hover:underline">
            Privacy
          </Link>
          <Link to="/admin" className="underline-offset-4 hover:underline">
            Staff
          </Link>
        </p>
      </div>
    </footer>
  );
}
