import { motion } from 'framer-motion';
import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import { LogoMark } from '@/components/layout/Logo';
import { Button } from '@/components/ui/button';

export function NotFound() {
  return (
    <section className="grid min-h-[50vh] items-center gap-10 lg:grid-cols-2">
      <div>
        <p className="eyebrow mb-4">Error 404</p>
        <h1 className="display text-[clamp(2.6rem,5vw,4.6rem)] font-extrabold leading-[1.02] tracking-[-0.04em]">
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
      <div aria-hidden="true" className="flex items-center gap-6 lg:justify-self-end">
        <motion.span
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
          className="display select-none text-[clamp(7rem,18vw,15rem)] font-black leading-none text-transparent [-webkit-text-stroke:2px_hsl(var(--foreground))]"
        >
          404
        </motion.span>
        <span className="group hidden sm:block">
          <LogoMark idle className="h-24 w-24 lg:h-32 lg:w-32" />
        </span>
      </div>
    </section>
  );
}
