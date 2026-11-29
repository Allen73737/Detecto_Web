import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';

/** Detecto mark: a shield with a scanning aperture. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <span className={cn('relative grid h-8 w-8 place-items-center', className)}>
      <span className="absolute inset-0 rounded-[10px] bg-gradient-to-br from-primary via-cyan to-iris opacity-90 transition-transform duration-500 ease-spring group-hover:rotate-[-8deg] group-hover:scale-105" />
      <span className="absolute inset-[1.5px] rounded-[9px] bg-background" />
      <svg viewBox="0 0 24 24" aria-hidden="true" className="relative h-[18px] w-[18px]">
        <defs>
          <linearGradient id="dg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="hsl(var(--primary))" />
            <stop offset="1" stopColor="hsl(var(--glow-cyan))" />
          </linearGradient>
        </defs>
        <path
          d="M12 2.5 4.5 5.5v6c0 4.6 3.1 8.6 7.5 10 4.4-1.4 7.5-5.4 7.5-10v-6L12 2.5Z"
          fill="none"
          stroke="url(#dg)"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <motion.circle
          cx="12"
          cy="11.5"
          r="3"
          fill="none"
          stroke="url(#dg)"
          strokeWidth="1.8"
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
        />
        <path d="m14.2 13.7 2.3 2.3" stroke="url(#dg)" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    </span>
  );
}
