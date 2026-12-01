import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Reveal } from '@/components/motion';

/** Long-form page: sticky intro on the left, numbered sections on the right. */
export function DocLayout({
  eyebrow,
  title,
  intro,
  children,
}: {
  eyebrow: string;
  title: ReactNode;
  intro?: ReactNode;
  children: ReactNode;
}) {
  return (
    <article className="grid gap-8 lg:grid-cols-[0.75fr_1.25fr] lg:gap-14">
      <Reveal className="lg:sticky lg:top-24 lg:self-start">
        <p className="eyebrow mb-4">
          <span className="h-px w-6 bg-primary" />
          {eyebrow}
        </p>
        <h1 className="display text-[clamp(2.6rem,5vw,4.6rem)] font-extrabold uppercase leading-[0.92] tracking-[-0.01em]">
          {title}
        </h1>
        {intro && (
          <div className="mt-5 max-w-md text-[15.5px] leading-relaxed text-muted-foreground">
            {intro}
          </div>
        )}
      </Reveal>
      <div className="space-y-6">{children}</div>
    </article>
  );
}

export function DocSection({
  n,
  Icon,
  title,
  children,
}: {
  n: number;
  Icon: LucideIcon;
  title: string;
  children: ReactNode;
}) {
  return (
    <Reveal
      as="section"
      className="spotlight group rounded-lg border bg-card p-7 transition-colors duration-500 hover:border-primary/25"
    >
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-lg border bg-background text-primary transition-transform duration-500 ease-spring group-hover:-rotate-6 group-hover:scale-110">
          <Icon aria-hidden="true" className="h-[18px] w-[18px]" />
        </span>
        <span className="font-mono text-xs text-muted-foreground">
          {String(n).padStart(2, '0')}
        </span>
      </div>
      <h2 className="mt-5 text-xl font-semibold tracking-tight">{title}</h2>
      <div className="mt-3 text-[15px] leading-relaxed text-muted-foreground [&_li]:relative [&_li]:pl-5 [&_li]:before:absolute [&_li]:before:left-0 [&_li]:before:top-[0.7em] [&_li]:before:h-1 [&_li]:before:w-1 [&_li]:before:rounded-full [&_li]:before:bg-primary [&_ol]:space-y-2 [&_strong]:text-foreground [&_ul]:space-y-2">
        {children}
      </div>
    </Reveal>
  );
}
