// Builds per-route rate limiters that reject through the shared error handler,
// so a 429 has the same response shape as every other error.
import type { RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { RateLimitError } from '../errors/app-error.js';

const WINDOW_MS = 60_000;

export function rateLimitPerMinute(limit: number): RequestHandler {
  return rateLimit({
    windowMs: WINDOW_MS,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, _res, next) => {
      next(new RateLimitError());
    },
  });
}
