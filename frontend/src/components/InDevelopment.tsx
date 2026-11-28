import { Construction } from 'lucide-react';

/** Honest placeholder for features that are not built yet. */
export function InDevelopment({ title, phase }: { title: string; phase: string }) {
  return (
    <section aria-labelledby="page-title" className="mx-auto max-w-2xl text-center">
      <h1 id="page-title" className="text-2xl font-semibold">
        {title}
      </h1>
      <p className="mt-4 inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm text-warning">
        <Construction aria-hidden="true" className="h-4 w-4" />
        In development — arrives in {phase}
      </p>
    </section>
  );
}
