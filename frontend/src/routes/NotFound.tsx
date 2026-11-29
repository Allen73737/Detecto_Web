import { motion } from 'framer-motion';
import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';

export function NotFound() {
  return (
    <section className="grid min-h-[50vh] items-center gap-10 lg:grid-cols-2">
      <div>
        <p className="eyebrow mb-4">Error 404</p>
        <h1 className="text-[clamp(2.4rem,5vw,4rem)] font-semibold leading-none tracking-tightest">
          Page not found
        </h1>
        <p className="mt-4 max-w-md text-muted-foreground">
          The page you asked for does not exist.
        </p>
        <Button asChild size="lg" className="group mt-8">
          <Link to="/">
            <ArrowLeft aria-hidden="true" className="group-hover/btn:-translate-x-1" />
            Back to the scanner
          </Link>
        </Button>
      </div>
      <motion.p
        aria-hidden="true"
        initial={{ opacity: 0, scale: 0.9, rotate: -4 }}
        animate={{ opacity: 1, scale: 1, rotate: 0 }}
        transition={{ duration: 1, ease: [0.16, 1, 0.3, 1] }}
        className="text-gradient select-none text-[clamp(8rem,22vw,18rem)] font-semibold leading-none tracking-tightest opacity-80"
      >
        404
      </motion.p>
    </section>
  );
}
