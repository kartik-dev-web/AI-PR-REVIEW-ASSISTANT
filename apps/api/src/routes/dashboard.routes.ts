// The dashboard's data routes. Everything here requires a login.
import { Router } from 'express';
import { createEventsController } from '../controllers/events.controller.js';
import { createRepoController } from '../controllers/repo.controller.js';
import { createReviewController } from '../controllers/review.controller.js';
import { createStatsController } from '../controllers/stats.controller.js';
import { rateLimitPerMinute } from '../middleware/rate-limit.js';
import { requireSession } from '../middleware/require-session.js';
import type { Services } from '../services/index.js';

const READS_PER_MINUTE = 120;
// A retry costs a model call, so it gets a much lower ceiling than reads.
const RETRIES_PER_MINUTE = 10;
// Browsers reconnect a dropped stream every few seconds, so this leaves room
// for that while stopping a runaway client.
const STREAM_OPENINGS_PER_MINUTE = 30;

// Middleware is attached per route, not to the whole router, so unknown paths
// still reach the 404 handler instead of being answered with 401.
export function createDashboardRoutes(services: Services): Router {
  const reviews = createReviewController(services.reviews);
  const stats = createStatsController(services.stats);
  const repos = createRepoController(services.access);
  const events = createEventsController(services.events);
  const router = Router();

  // One limiter instance shared by every read, so they draw on one budget.
  // It runs before the login check so unauthenticated floods are limited too.
  const read = [rateLimitPerMinute(READS_PER_MINUTE), requireSession(services.auth)];
  const write = [rateLimitPerMinute(RETRIES_PER_MINUTE), requireSession(services.auth)];
  const stream = [rateLimitPerMinute(STREAM_OPENINGS_PER_MINUTE), requireSession(services.auth)];

  router.get('/repos', ...read, repos.list);
  router.get('/reviews', ...read, reviews.list);
  router.get('/reviews/:id', ...read, reviews.get);
  router.post('/reviews/:id/retry', ...write, reviews.retry);
  router.get('/stats', ...read, stats.get);
  router.get('/stats/score-history', ...read, stats.scoreHistory);
  router.get('/events', ...stream, events.stream);

  return router;
}
