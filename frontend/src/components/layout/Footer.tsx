import { Link } from 'react-router-dom';

export function Footer() {
  return (
    <footer className="mt-16 border-t">
      <div className="container flex flex-col gap-2 py-6 text-sm text-muted-foreground sm:flex-row sm:justify-between">
        <p>Detecto — Check Before You Trust. Free and open source.</p>
        <p>
          <Link to="/privacy" className="underline-offset-4 hover:underline">
            How we handle your data
          </Link>
        </p>
      </div>
    </footer>
  );
}
