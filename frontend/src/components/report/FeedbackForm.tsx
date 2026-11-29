import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { ErrorNote, Label, Textarea } from '@/components/ui/primitives';
import { api } from '@/lib/api';

const schema = z.object({
  rating: z.enum(['correct', 'incorrect', 'unsure'], { required_error: 'Choose an option.' }),
  comment: z.string().max(1000, 'At most 1000 characters.').optional(),
});
type Values = z.infer<typeof schema>;

export function FeedbackForm({ reportId }: { reportId: string }) {
  const { register, handleSubmit, formState } = useForm<Values>({ resolver: zodResolver(schema) });
  const m = useMutation({
    mutationFn: (v: Values) => api.feedback(reportId, v.rating, v.comment ?? ''),
  });

  if (m.isSuccess)
    return (
      <p role="status" className="text-sm text-primary">
        Thanks — your feedback was queued for human review. It is never used for training
        automatically.
      </p>
    );

  return (
    <form onSubmit={handleSubmit((v) => m.mutate(v))} className="space-y-3">
      <fieldset>
        <legend className="text-sm font-medium">Was this assessment right?</legend>
        <div className="mt-3 flex flex-wrap gap-2 text-sm">
          {(['correct', 'incorrect', 'unsure'] as const).map((r) => (
            <label key={r} className="cursor-pointer">
              <input type="radio" value={r} {...register('rating')} className="peer sr-only" />
              <span className="inline-flex items-center rounded-full border bg-background/50 px-4 py-2 transition-all duration-300 hover:-translate-y-0.5 hover:border-primary/40 active:scale-95 peer-checked:border-primary peer-checked:bg-primary/15 peer-checked:text-primary peer-focus-visible:ring-2 peer-focus-visible:ring-ring">
                {r === 'correct' ? 'Yes' : r === 'incorrect' ? 'No' : 'Not sure'}
              </span>
            </label>
          ))}
        </div>
        {formState.errors.rating && (
          <p className="mt-1 text-xs text-destructive">{formState.errors.rating.message}</p>
        )}
      </fieldset>
      <div>
        <Label htmlFor="fb-comment">Comment (optional — do not include personal details)</Label>
        <Textarea id="fb-comment" rows={2} {...register('comment')} className="mt-1" />
        {formState.errors.comment && (
          <p className="mt-1 text-xs text-destructive">{formState.errors.comment.message}</p>
        )}
      </div>
      <ErrorNote error={m.error} />
      <Button type="submit" variant="secondary" disabled={m.isPending}>
        Send feedback
      </Button>
    </form>
  );
}
