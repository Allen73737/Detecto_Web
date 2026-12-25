import { Router } from 'express';
import { z } from 'zod';
import { ah, newId, nowIso } from '../lib/util.js';
import type { Ctx } from './context.js';

const Likert = z.number().int().min(1).max(5);

// Anonymous usability study: numbers and choices only, no free text, no identity, no IP stored.
export function studyRouter(ctx: Ctx): Router {
  const r = Router();
  r.post(
    '/study/responses',
    ah(async (req, res) => {
      const body = z
        .object({
          sus: z.array(Likert).length(10),
          helpful: Likert,
          trust: Likert,
          tasks: z.record(z.enum(['t1', 't2', 't3']), z.enum(['correct', 'incorrect'])),
          experience: z.enum(['low', 'medium', 'high']),
          device: z.enum(['phone', 'computer']),
        })
        .strict()
        .parse(req.body);
      await ctx.store.studyResponses.insert({ id: newId(), createdAt: nowIso(), ...body });
      res.status(201).json({ status: 'recorded', message: 'Thank you for taking part.' });
    }),
  );
  return r;
}
