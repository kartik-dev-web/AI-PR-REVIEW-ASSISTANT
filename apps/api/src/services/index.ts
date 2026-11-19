// Builds every service the API uses, wired to its dependencies. This is the
// one place where the pieces are connected; tests pass in fakes.
import type { GithubUserClient } from '../integrations/github-user.js';
import { type ReviewEventBus, reviewEvents } from '../lib/review-events.js';
import { createAccessService } from './access.service.js';
import { createAuthService } from './auth.service.js';
import { createEventStreamService } from './event-stream.service.js';
import { createReviewQueryService } from './review-query.service.js';
import { createStatsService } from './stats.service.js';

export function createServices(githubUser: GithubUserClient, bus: ReviewEventBus = reviewEvents) {
  const access = createAccessService(githubUser);
  return {
    auth: createAuthService(githubUser),
    access,
    reviews: createReviewQueryService(access),
    stats: createStatsService(access),
    events: createEventStreamService(access, bus),
  };
}

export type Services = ReturnType<typeof createServices>;
